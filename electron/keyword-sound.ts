import { promises as fs } from "node:fs";

// Short original pop/chime, generated locally without external audio assets.
export async function createKeywordSound(file: string) {
  try { await fs.access(file); return; } catch {}
  const rate = 48000, frames = 16800;
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    const t = i / rate, envelope = Math.min(1, t / 0.008) * Math.exp(-18 * t) * (1 - i / frames);
    const sample = (Math.sin(2 * Math.PI * (880 * t - 450 * t * t)) + 0.3 * Math.sin(2 * Math.PI * 1320 * t)) * envelope * 0.24;
    wav.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  await fs.writeFile(file, wav);
}
