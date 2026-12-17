import { usableForScript, type Shot } from "../shared/analyzer";
import { sceneDescription } from "../shared/scene-description";
import type { Beat, Project } from "../shared/types";

// This operation only receives saved shot records. It has no analyzer or provider dependency.
export function fillMissingScenes(project: Project, shots: Shot[], blocked?: (file:string,start:number,duration:number)=>boolean, preferred?:Set<string>) {
  const assets = project.assets.filter(a => !a.error && !a.placeholder);
  const byPath = new Map(assets.map(a => [a.path,a]));
  const byId = new Map(assets.map(a => [a.id,a]));
  const pending = project.beats.filter(b => b.missingFootage || b.placeholderFor || !byId.has(b.assetId));
  const used = new Set<string>();
  const noRepeat = project.avoidRepeatedShots !== false;
  const occupied = new Map<string,Beat[]>();
  for (const beat of project.beats) {
    const asset = byId.get(beat.assetId);
    if (!asset || pending.includes(beat)) continue;
    occupied.set(asset.path,[...(occupied.get(asset.path) || []),beat]);
  }
  for (const shot of shots) {
    if (occupied.get(shot.file)?.some(b => byPath.get(shot.file)?.kind === "image" ||
        (shot.startMs < b.sourceInMs + b.durationMs && b.sourceInMs < shot.endMs))) used.add(shot.sceneId || shot.hash);
  }

  const candidates = shots.flatMap(shot => {
    const asset = byPath.get(shot.file);
    if (!asset || !usableForScript(shot) || !shot.semantic) return [];
    const s = shot.semantic;
    const text = [s.description,s.setting,...s.subjects,...s.actions,...s.tags,shot.confirmedContext].join(" ").toLocaleLowerCase("vi");
    return [{shot,asset,text,codes:s.tags.map(t=>t.trim().toUpperCase())}];
  });
  const plans = pending.map(beat => {
    const visual = beat.sceneDescription || beat.placeholderFor?.suggestedFootage || beat.missingFootage?.suggestedFootage || beat.voice;
    const words = [...new Set(visual.toLocaleLowerCase("vi").match(/[\p{L}\p{N}]+/gu))];
    const phrases = visual.toLocaleLowerCase("vi").match(/[\p{L}\p{N}]+/gu) || [];
    const pairs = [...new Set(phrases.slice(1).map((w,i)=>phrases[i]+" "+w))];
    const options = candidates.flatMap(c => {
      if (beat.sceneCodes?.length && !beat.sceneCodes.some(code=>c.codes.includes(code.toUpperCase()))) return [];
      if (c.asset.kind === "video" && Math.min(c.shot.endMs,c.asset.durationMs)-c.shot.startMs < beat.durationMs) return [];

      const phraseHits = pairs.filter(pair=>c.text.includes(pair)).length;
      const hits = words.filter(w=>w.length>2 && c.text.includes(w)).length;
      if (words.length && !(phraseHits || (words.length === 1 && hits))) return [];
      if (!words.length && !beat.sceneCodes?.length) return [];
      if (blocked?.(c.asset.path,c.shot.startMs,beat.durationMs)) return [];
      return [{...c,score:phraseHits*3+hits}];
    }).sort((a,b)=>Number(!!preferred?.has(b.asset.id))-Number(!!preferred?.has(a.asset.id)) || b.score-a.score);
    return {beat,options};
  }).sort((a,b)=>a.options.length-b.options.length);
  let filled = 0;
  for (const {beat,options} of plans) {
    const candidate = options.find(({shot,asset}) => !noRepeat || (!used.has(shot.sceneId || shot.hash) &&
      !occupied.get(asset.path)?.some(b=>asset.kind==="image" || (shot.startMs<b.sourceInMs+b.durationMs && b.sourceInMs<shot.startMs+beat.durationMs))));
    if (!candidate) continue;
    const {asset,shot} = candidate;
    beat.sceneDescription = sceneDescription(beat);
    Object.assign(beat,{assetId:asset.id,sourceInMs:shot.startMs});
    delete beat.usePlaceholder;
    delete beat.missingFootage; delete beat.placeholderFor; delete beat.placeholderSource;
    used.add(shot.sceneId || shot.hash);
    occupied.set(asset.path,[...(occupied.get(asset.path) || []),beat]);
    filled++;
  }
  if (filled) { project.output=undefined; project.outputNotice=undefined; }
  const missing = project.beats.flatMap((b,i) => b.missingFootage || b.placeholderFor || !byId.has(b.assetId) ? [i+1] : []);
  return {project,filled,remaining:missing.length,missing};
}
