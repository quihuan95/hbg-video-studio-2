"""Local shot detection and timestamped contact sheets. Never modifies source."""
from bisect import bisect_right
import argparse, json, math, os, subprocess, sys
import cv2
import numpy as np
from scenedetect import detect, ContentDetector

def emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)

def run(args):
    result = subprocess.run(args, capture_output=True, check=True)
    return result.stdout

def extract_frame(ffmpeg, file, timestamp):
    """A successful FFmpeg exit can still contain zero frames (e.g. at EOF)."""
    for accurate_seek in (False, True):
        source = ['-i', file, '-ss', str(timestamp)] if accurate_seek else ['-ss', str(timestamp), '-i', file]
        data = run([ffmpeg, '-v', 'error', *source, '-map', '0:v:0', '-frames:v', '1',
                    '-vf', 'scale=640:-2', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'])
        if not data:
            continue
        image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
        if image is not None:
            return data, image
    return None

def timestamps(start_ms, end_ms):
    for left in range(start_ms, end_ms, 1000):
        yield (left + min(left + 1000, end_ms)) // 2


def timestamp_text(ms):
    seconds, millis = divmod(ms, 1000)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f'{hours:02}:{minutes:02}:{seconds:02}.{millis:03}'


def write_grid(folder, name, cells):
    # Each frame keeps its aspect ratio. The timestamp sits outside the image.
    first = cells[0][1]
    scale = 512 / max(first.shape[:2])
    width = max(180, round(first.shape[1] * scale))
    height = max(1, round(first.shape[0] * scale))
    footer = 32
    canvas = np.zeros((2 * (height + footer), 2 * width, 3), np.uint8)
    for i, (ms, image) in enumerate(cells):
        top, left = (i // 2) * (height + footer), (i % 2) * width
        ratio = min(width / image.shape[1], height / image.shape[0])
        w, h = max(1, round(image.shape[1] * ratio)), max(1, round(image.shape[0] * ratio))
        x, y = left + (width - w) // 2, top + (height - h) // 2
        canvas[y:y+h, x:x+w] = cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA)
        cv2.putText(canvas, timestamp_text(ms), (left + 6, top + height + 23),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.66, (255, 255, 255), 1, cv2.LINE_AA)
    dest = os.path.join(folder, name + '.jpg')
    ok, jpeg = cv2.imencode('.jpg', canvas, [cv2.IMWRITE_JPEG_QUALITY, 87])
    if not ok:
        raise ValueError('Cannot encode shot grid')
    with open(dest, 'wb') as target:
        target.write(jpeg)
    return {'path': dest, 'timestampsMs': [ms for ms, _ in cells]}


def presentation_times(args):
    # Packet presentation times include frame reordering and variable frame rates.
    output = run([args.ffprobe, '-v', 'error', '-select_streams', 'v:0',
                  '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', args.file])
    values = []
    for line in output.splitlines():
        try:
            value = float(line.split(b',', 1)[0])
        except ValueError:
            continue
        if math.isfinite(value):
            values.append(value)
    return sorted(set(values))


def sample_shot(args, start_ms, end_ms, still, pts, format_start):
    frames, grids, cells, missing = [], [], [], []
    prefix = f'{start_ms}-{end_ms}'
    samples = [0] if still else timestamps(start_ms, end_ms)
    previous_seek, extracted = None, None
    for ms in samples:
        # Select the frame on screen at the sample time, even if the next frame
        # belongs to another scene or the final frame lasts several seconds.
        seek = ms / 1000
        if pts:
            index = max(0, bisect_right(pts, pts[0] + seek + 0.000001) - 1)
            seek = max(0, pts[index] - format_start - 0.000002)
        if seek != previous_seek:
            extracted = extract_frame(args.ffmpeg, args.file, seek)
            previous_seek = seek
        if extracted is None:
            missing.append(ms)
            continue
        data, gray = extracted
        out = os.path.join(args.output, f'{prefix}-frame-{ms}.jpg')
        with open(out, 'wb') as target:
            target.write(data)
        blur = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        frames.append({'path': out, 'timestampMs': ms, 'blur': blur,
                       'informative': float(gray.std()) > 8 and blur > 15})
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        cells.append((ms, image))
        if len(cells) == 4:
            grids.append(write_grid(args.output, f'{prefix}-grid-{len(grids)}', cells))
            cells = []
    if cells:
        grids.append(write_grid(args.output, f'{prefix}-grid-{len(grids)}', cells))
    return {'frames': frames, 'grids': grids, 'missingSamplesMs': missing,
            'sampleStartMs': start_ms, 'sampleEndMs': end_ms}


def main():
    parser = argparse.ArgumentParser()
    for name in ['file', 'output', 'ffmpeg', 'ffprobe']:
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--range-ms', type=int, nargs=2)
    a = parser.parse_args()
    os.makedirs(a.output, exist_ok=True)
    still = os.path.splitext(a.file)[1].lower() in ['.jpg', '.jpeg', '.png']
    meta = json.loads(run([a.ffprobe, '-v', 'error', '-show_format', '-show_streams', '-of', 'json', a.file]))
    stream = next(s for s in meta['streams'] if s['codec_type'] == 'video')
    pts = [] if still else presentation_times(a)
    format_start = float(meta['format'].get('start_time') or 0)
    if a.range_ms:
        emit(sample_shot(a, *a.range_ms, still, pts, format_start))
        return
    num, den = (float(v) for v in stream.get('avg_frame_rate', '0/1').split('/'))
    fps = num / den if den else 0
    duration = 5.0 if still else 0
    if not still:
        for value in (stream.get('duration'), meta['format'].get('duration')):
            try:
                candidate = float(value)
                if math.isfinite(candidate) and candidate > 0:
                    duration = candidate
                    break
            except (TypeError, ValueError):
                continue
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('Cannot determine video duration')
    emit({'event': 'metadata', 'durationMs': round(duration * 1000), 'width': stream['width'], 'height': stream['height'], 'fps': fps})
    scenes = [] if still else detect(a.file, ContentDetector(threshold=27), show_progress=False)
    ranges = [(s.get_seconds(), e.get_seconds()) for s, e in scenes] or [(0, duration)]
    emit({'event': 'detected', 'count': len(ranges)})
    for index, (start, end) in enumerate(ranges):
        start_ms, end_ms = round(max(0, start) * 1000), round(min(duration, end) * 1000)
        if end_ms > start_ms:
            emit({'event': 'shot', 'index': index, 'sceneIndex': index,
                  'startMs': start_ms, 'endMs': end_ms, **sample_shot(a, start_ms, end_ms, still, pts, format_start)})

if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print(str(e), file=sys.stderr)
        sys.exit(1)
