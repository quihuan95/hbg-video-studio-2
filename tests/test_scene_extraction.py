import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('analyzer', ROOT / 'scripts' / 'analyze-scenes.py')
analyzer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(analyzer)


class FrameExtractionTests(unittest.TestCase):
    def test_sampling_stays_inside_shot_including_partial_second(self):
        self.assertEqual(list(analyzer.timestamps(1200, 3450)), [1700, 2700, 3325])
        self.assertEqual(list(analyzer.timestamps(0, 8000)), list(range(500, 8000, 1000)))
        self.assertEqual(list(analyzer.timestamps(109, 110)), [109])

    def test_grid_preserves_color_order_footer_and_empty_cells(self):
        import cv2
        import numpy as np
        colors = [(20, 20, 220), (20, 220, 20), (220, 20, 20)]
        cells = [(500 + i*1000, np.full((100, 200, 3), color, np.uint8)) for i, color in enumerate(colors)]
        with tempfile.TemporaryDirectory() as folder:
            grid = analyzer.write_grid(folder, 'test', cells)
            img = cv2.imdecode(np.fromfile(grid['path'], np.uint8), cv2.IMREAD_COLOR)
            self.assertEqual(grid['timestampsMs'], [500, 1500, 2500])
            self.assertEqual(analyzer.timestamp_text(3723456), '01:02:03.456')
            for i, color in enumerate(colors):
                top, left = (i // 2) * 288, (i % 2) * 512
                np.testing.assert_allclose(img[top+100, left+100], color, atol=4)
                self.assertGreater(img[top+256:top+288, left:left+512].max(), 180)
            # JPEG chroma subsampling can bleed across the cell boundary.
            self.assertLess(img[290:, 514:].max(), 5)

    def test_empty_success_at_eof_does_not_read_nonexistent_file(self):
        with patch.object(analyzer, 'run', return_value=b'') as run:
            self.assertIsNone(analyzer.extract_frame('ffmpeg', 'source.mp4', 99))
            self.assertEqual(run.call_count, 2)
            self.assertLess(run.call_args_list[0].args[0].index('-ss'), run.call_args_list[0].args[0].index('-i'))
            self.assertGreater(run.call_args_list[1].args[0].index('-ss'), run.call_args_list[1].args[0].index('-i'))

    def test_fallback_returns_decoded_image_and_original_jpeg(self):
        _, jpeg = analyzer.cv2.imencode('.jpg', analyzer.np.zeros((32, 32), dtype=analyzer.np.uint8))
        data = jpeg.tobytes()
        with patch.object(analyzer, 'run', side_effect=[b'', data]):
            result = analyzer.extract_frame('ffmpeg', 'source.mp4', 1)
            self.assertEqual(result[0], data)
            self.assertEqual(result[1].shape, (32, 32))

    def test_invalid_jpeg_is_skipped_and_real_ffmpeg_errors_are_not_hidden(self):
        with patch.object(analyzer, 'run', return_value=b'invalid jpeg'):
            self.assertIsNone(analyzer.extract_frame('ffmpeg', 'source.mp4', 1))
        with patch.object(analyzer, 'run', side_effect=subprocess.CalledProcessError(1, 'ffmpeg')):
            with self.assertRaises(subprocess.CalledProcessError):
                analyzer.extract_frame('ffmpeg', 'source.mp4', 1)

    def test_real_ffmpeg_unicode_path_and_missing_end_frame(self):
        ffmpeg = ROOT / 'node_modules' / '@ffmpeg-installer' / 'win32-x64' / 'ffmpeg.exe'
        if not ffmpeg.exists():
            self.skipTest('Windows FFmpeg is unavailable')
        (ROOT / '.local').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ROOT / '.local') as folder:
            source = str(Path(folder) / 'cáº£nh thá»­ nghiá»‡m.mp4')
            analyzer.run([str(ffmpeg), '-v', 'error', '-y', '-f', 'lavfi', '-i',
                          'testsrc=size=320x180:rate=30:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source])
            self.assertIsNotNone(analyzer.extract_frame(str(ffmpeg), source, 0.5))
            self.assertIsNone(analyzer.extract_frame(str(ffmpeg), source, 2.0))


if __name__ == '__main__':
    unittest.main()
