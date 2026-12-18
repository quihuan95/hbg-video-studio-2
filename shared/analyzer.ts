import { z } from "zod";
export const PIPELINE = "hbg-grid-1fps-v2";
export const optionsSchema = z.object({
  limitsEnabled: z.boolean().default(false),
  maxFrames: z.number().int().min(1).max(500).default(100),
  maxCalls: z.number().int().min(1).max(500).default(30),
  maxUsd: z.number().positive().max(1000).default(1),
  inputRate: z.number().positive().max(1000).default(1),
  outputRate: z.number().positive().max(1000).default(4),
});
export type AnalyzerOptions = z.infer<typeof optionsSchema>;
export const semanticSchema = z.object({
  description: z.string().max(8000), subjects: z.array(z.string()), actions: z.array(z.string()),
  setting: z.string(), angle: z.string(), cameraMotion: z.string(),
  quality: z.enum(["good", "usable", "poor"]), tags: z.array(z.string()),
  visualIntent: z.array(z.string()), uncertainties: z.array(z.string()),
  needsReview: z.boolean(), complexAction: z.boolean(), contradiction: z.boolean(),
});
export function sceneLabels(guide = ""): string[] {
  return [...new Set(guide.split(/\r?\n/).map(line => line.split(":", 1)[0].trim()).filter(Boolean))];
}

export function matchingLabels(guide: string | undefined, shot: Shot): string[] {
  const tags = new Set(shot.semantic?.tags.map(tag => tag.trim().toLocaleLowerCase("vi")));
  return sceneLabels(guide).filter(label => tags.has(label.toLocaleLowerCase("vi")));
}

export type Semantic = z.infer<typeof semanticSchema>;
export interface Shot {
  sceneId?: string;
  id: string; hash: string; file: string; startMs: number; endMs: number;
  frames: { path: string; timestampMs: number; blur: number; informative: boolean }[];
  grids: { path: string; timestampsMs: number[] }[];
  sampleStartMs: number; sampleEndMs: number; missingSamplesMs: number[];
  status: string; semantic?: Semantic; model?: string; error?: string;
  confirmedContext?: string; verified?: boolean; pass: number;
}
export interface AnalyzerSnapshot {
  summary?:string;
  shots: Shot[]; files: { hash: string; file: string; durationMs: number; width: number; height: number; fps: number; status: string }[];
  calls: number; frames: number; inputTokens: number; outputTokens: number; costUsd: number;
}
export function usableForScript(s: Shot): boolean {
  if (s.status !== "complete" || !s.semantic) return false;
  return !!s.verified || (s.semantic.quality !== "poor" && !s.semantic.needsReview && !s.semantic.contradiction);
}
export function rankShots(shots: Shot[], query: string, durationMs: number, context = "", used: string[] = []) {
  const words = query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return shots.filter(s => s.semantic && s.status === "complete" && s.verified && s.endMs - s.startMs >= durationMs &&
    (!context || s.confirmedContext?.toLocaleLowerCase() === context.toLocaleLowerCase()))
    .map(s => {
      const text = JSON.stringify(s.semantic).toLocaleLowerCase();
      const matches = [...new Set(words)].filter(w => w.length > 2 && text.includes(w));
      return { shot: s, score: matches.length * 3 + (s.semantic!.quality === "good" ? 2 : 0) - (used.includes(s.id) ? 4 : 0), reason: matches.join(", ") };
    }).filter(x => x.reason).sort((a, b) => b.score - a.score);
}

export function projectShots(assets:import("./types").Asset[],shots:Shot[]){
  const files=assets.filter(a=>!a.error&&!a.placeholder);
  const hashes=new Map<string,string>(),paths=new Map<string,string>();
  for(const asset of files){
    const hash=asset.thumbnail?.match(/(?:^|[\\/])([a-f0-9]{64})\.jpg$/i)?.[1];
    if(hash)hashes.set(hash,asset.path);
    else paths.set(asset.path.toLowerCase(),asset.path);
  }
  return shots.flatMap(s=>{
    const file=hashes.get(s.hash)||paths.get(s.file.toLowerCase());
    return file?[file===s.file?s:{...s,file}]:[];
  });
}
export function analysisCounts(assets:import("./types").Asset[],shots:Shot[]){
  const complete=projectShots(assets,shots).filter(s=>s.status==="complete"&&s.semantic);
  return {files:assets.filter(a=>!a.error&&!a.placeholder).length, analyzedFiles:new Set(complete.map(s=>s.file)).size,
    complete:complete.length, usable:complete.filter(usableForScript).length};
}
