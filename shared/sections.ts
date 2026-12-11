import { timeline, type Project } from "./types";

export function sections(p: Project) {
  const groups: { firstIndex: number; lastIndex: number; text: string; startMs: number; endMs: number }[] = [];
  for (const [i, beat] of timeline(p).entries()) {
    if (i === 0 || beat.sectionStart) groups.push({ firstIndex: i, lastIndex: i, text: beat.overlay, startMs: beat.timelineInMs, endMs: beat.timelineOutMs });
    else { const last = groups[groups.length - 1]; last.lastIndex = i; last.endMs = beat.timelineOutMs; }
  }
  return groups;
}

export function keywordCues(p: Project) {
  return sections(p).filter(s => s.text.trim()).map(s => ({ text: s.text, startMs: s.startMs, endMs: Math.min(s.endMs, s.startMs + 2500) }));
}

export function onScreenCues(p: Project) {
  const cues: {text:string;startMs:number;endMs:number}[] = [];
  const plan = p.scenePlan || [];
  let row = -1;
  for (const [i, beat] of timeline(p).entries()) {
    if (!i || beat.sectionStart || beat.planSegment !== p.beats[i-1].planSegment) row++;
    const text = plan[row]?.onScreen?.trim();
    if (!text || beat.planSegment !== (plan[row].name || "Phân đoạn " + (row+1))) continue;
    const last = cues[cues.length - 1];
    if (last && last.text === text && last.endMs === beat.timelineInMs) last.endMs = beat.timelineOutMs;
    else cues.push({text,startMs:beat.timelineInMs,endMs:beat.timelineOutMs});
  }
  return cues;
}
