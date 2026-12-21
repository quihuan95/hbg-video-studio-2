import {recordingText,narrationGroups} from "./narration";
import {spokenVietnamese} from "./pronunciation";
import {projectShots,type Shot} from "./analyzer";
import { timeline, voiceSignature, type Project, type Cue } from "./types";

type Brand = Pick<Project, "logo" | "outro" | "outroDurationMs">;

export function withBrand(p: Project, defaults: Brand, replace = false): Project {
  if (p.brandApplied && !replace) return p;
  if (!defaults.logo && !defaults.outro) return p;
  const next = { ...p, brandApplied: true };
  if (defaults.logo && (replace || !p.logo)) next.logo = defaults.logo;
  if (defaults.outro && defaults.outroDurationMs && (replace || !p.outro)) {
    const body = p.beats.length ? p.beats.reduce((ms,b) => ms + b.durationMs,0) : bodyDurationMs(p);
    const duration = (body + defaults.outroDurationMs) / 1000;
    if (duration <= 600) {
      next.duration = duration;
      next.outro = defaults.outro;
      next.outroDurationMs = defaults.outroDurationMs;
    }
  }
  if (next.logo !== p.logo || next.outro !== p.outro) delete next.output;
  return next;
}

export function bodyDurationMs(p: Project): number {
  if (p.outro && !p.outroDurationMs)
    throw new Error("Chưa đọc được thời lượng outro. Hãy chọn lại file outro.");
  const ms = Math.round(p.duration * 1000) - (p.outro ? p.outroDurationMs! : 0);
  if (ms < 100)
    throw new Error(
      "Outro chiếm hết thời lượng video. Hãy tăng tổng thời lượng hoặc chọn outro ngắn hơn.",
    );
  return ms;
}

export function fitVoiceTimeline(p: Project): void {
  const bodyMs = bodyDurationMs(p);
  if (!p.voiceDurationMs || p.voiceDurationMs > bodyMs)
    throw new Error(
      `Voice dài ${((p.voiceDurationMs || 0) / 1000).toFixed(1)}s, phần nội dung còn ${(bodyMs / 1000).toFixed(1)}s sau khi trừ outro. Hãy tăng tổng thời lượng hoặc rút lời; audio đã tạo được giữ lại.`,
    );
  if (!p.captionCues || p.captionCues.length !== p.beats.length)
    throw new Error("Thiếu alignment để căn timeline.");
  const cues = p.captionCues;
  const assets = new Map(p.assets.map(asset => [asset.id, asset]));
  const capacity = p.beats.map(beat => {
    const asset = assets.get(beat.assetId);
    return asset?.kind === "video" ? asset.durationMs - beat.sourceInMs : bodyMs;
  });
  // A cut can move inside the silence between captions. Reserve enough source
  // for subsequent cuts before choosing the boundary nearest the next cue.
  const earliest = new Array<number>(cues.length + 1);
  const latest = new Array<number>(cues.length + 1);
  earliest[cues.length] = latest[cues.length] = bodyMs;
  for (let i = cues.length - 1; i >= 0; i--) {
    earliest[i] = Math.max(i ? cues[i-1].endMs : 0, earliest[i+1] - capacity[i]);
    latest[i] = Math.min(i ? cues[i].startMs : 0, latest[i+1] - 100);
    if (capacity[i] < 100 || earliest[i] > latest[i] || cues[i].endMs > bodyMs)
      throw new Error(`Không thể căn hình theo voice ở cảnh ${i+1}. Hãy chọn đoạn nguồn dài hơn hoặc chỉnh lời đọc.`);
  }
  let start = 0;
  for (let i = 0; i < cues.length; i++) {
    const end = Math.min(latest[i+1], start + capacity[i]);
    p.beats[i].durationMs = end - start;
    start = end;
  }
}

export function repairAlignedSourceOverrun(p: Project): boolean {
  if (!p.voicePath || p.voiceSignature !== voiceSignature(p) || !p.captionCues?.length) return false;
  const overrun = p.beats.some(b => {
    const a = p.assets.find(asset => asset.id === b.assetId);
    return a?.kind === "video" && b.sourceInMs + b.durationMs > a.durationMs;
  });
  if (!overrun) return false;
  fitVoiceTimeline(p);
  return true;
}

export function validateTimeline(project: Project, requireVoice = false): void {
  if (!project.beats.length) throw new Error("Timeline chưa có cảnh.");
  const ids = new Set<string>();
  const used = new Map<string, { start: number; end: number; index: number }[]>();
  for (const [i, b] of project.beats.entries()) {
    if (b.missingFootage) throw new Error(`Cảnh ${i+1} đang chờ bổ sung footage: ${b.missingFootage.suggestedFootage}`);
    if (ids.has(b.id)) throw new Error("ID cảnh bị trùng.");
    ids.add(b.id);
    const asset = project.assets.find((a) => a.id === b.assetId && !a.error);
    if (!asset) throw new Error(`Cảnh ${i + 1} chưa chọn footage hợp lệ.`);
    if (project.avoidRepeatedShots !== false) {
      const key = asset.path.replace(/\\/g, "/").toLowerCase();
      const previous = used.get(key) || [];
      const overlap = previous.find(r => asset.kind === "image" || (b.sourceInMs < r.end && b.sourceInMs + b.durationMs > r.start));
      if (overlap) throw new Error(`NEEDS_INPUT: Cảnh ${i + 1} lặp footage với cảnh ${overlap.index + 1}. Hãy chọn shot khác, đổi đoạn nguồn hoặc bổ sung footage.`);
      previous.push({ start: b.sourceInMs, end: b.sourceInMs + b.durationMs, index: i });
      used.set(key, previous);
    }
    if (
      !Number.isInteger(b.durationMs) ||
      b.durationMs < 100 ||
      !Number.isInteger(b.sourceInMs) ||
      b.sourceInMs < 0
    )
      throw new Error(`Timing cảnh ${i + 1} không hợp lệ.`);
    if (
      asset.kind === "video" &&
      b.sourceInMs + b.durationMs > asset.durationMs
    )
      throw new Error(
        `Cảnh ${i + 1} vượt thời lượng nguồn. Hãy đổi cảnh hoặc điểm bắt đầu.`,
      );
  }
  const duration = project.beats.reduce((n, b) => n + b.durationMs, 0);
  if (Math.abs(duration - bodyDurationMs(project)) > 1)
    throw new Error(
      `Timeline nội dung dài ${(duration / 1000).toFixed(2)}s, mục tiêu ${(bodyDurationMs(project) / 1000).toFixed(2)}s. Hãy điều chỉnh thời lượng các cảnh.`,
    );
  if (requireVoice) {
    if (
      !project.voicePath ||
      project.voiceSignature !== voiceSignature(project) ||
      !project.captionCues?.length
    )
      throw new Error("Cần tạo voice và alignment cho bản lời thoại hiện tại.");
    if (!project.voiceDurationMs || project.voiceDurationMs > duration)
      throw new Error("Voice vượt thời lượng timeline.");
    const items = timeline(project);
    if (project.captionCues.length !== items.length)
      throw new Error("Số cue không khớp kịch bản. Hãy căn lại voice.");
    for (let i = 0; i < items.length; i++) {
      const c = project.captionCues[i];
      const b = items[i];
      if (
        c.startMs < (project.independentCaptions ? (project.captionCues[i-1]?.endMs ?? 0) : b.timelineInMs) ||
        c.endMs > (project.independentCaptions ? duration : b.timelineOutMs) ||
        c.endMs <= c.startMs ||
        c.text !== b.caption
      )
        throw new Error(
          `Phụ đề cảnh ${i + 1} chưa khớp timeline. Hãy tạo lại voice hoặc khôi phục timing đã căn.`,
        );
    }
  }
}

export interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}
export function alignSubtitlePhrases(project: Project, response: {alignment?: Alignment; normalized_alignment?: Alignment}) {
  const text = recordingText(project);
  const alignment = [response.alignment,response.normalized_alignment].find(candidate =>
    candidate?.characters?.join("") === text &&
    candidate.characters.length === candidate.character_start_times_seconds?.length &&
    candidate.characters.length === candidate.character_end_times_seconds?.length);
  if (!alignment) throw new Error("Bản thu chưa có timestamp khớp lời Việt. Hãy tạo lại voice hoặc khôi phục cache ElevenLabs.");
  let offset = 0;
  let previousEnd = 0;
  return narrationGroups(project.beats).map(group => {
    const voice = group.voice.trim();
    // Keep decimal separators inside the same phrase, and attach closing quotes.
    const boundaries = /[,.!?;:…]+[”’"'»)]*|\n+/gu;
    const spans: [number, number][] = [];
    let start = 0;
    for (const match of voice.matchAll(boundaries)) {
      const end = match.index + match[0].length;
      if (/^[.,]$/.test(match[0]) && /\d/.test(voice[match.index-1] || "") && /\d/.test(voice[end] || "")) continue;
      spans.push([start,end]);
      start=end;
    }
    if(start<voice.length)spans.push([start,voice.length]);
    const cues = spans.flatMap(([left,right]) => {
      const raw=voice.slice(left,right), phrase=raw.trim();
      if(!/[\p{L}\p{N}]/u.test(phrase))return [];
      // Index the actual TTS text while keeping the written spelling in the source caption.
      const first=offset+[...spokenVietnamese(voice.slice(0,left+raw.length-raw.trimStart().length))].length;
      const last=first+[...spokenVietnamese(phrase)].length-1;
      const startMs=Math.max(previousEnd,Math.round(alignment.character_start_times_seconds[first]*1000));
      const endMs=Math.min(project.voiceDurationMs ?? Infinity,Math.round(alignment.character_end_times_seconds[last]*1000));
      if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)
        throw new Error("Không đủ timestamp ElevenLabs để chia phụ đề tại dấu câu.");
      previousEnd=endMs;
      return [{startMs,endMs,text:phrase}];
    });
    offset += [...spokenVietnamese(voice)].length+1;
    return cues;
  });
}
export function selectVoiceAlignment(
  project: Project,
  response: {
    alignment?: Alignment | null;
    normalized_alignment?: Alignment | null;
  },
): Cue[] {
  // Original alignment follows the submitted text; normalized alignment may spell
  // out numbers, abbreviations or pronunciation and cannot be indexed as input.
  for (const candidate of [response.alignment, response.normalized_alignment]) {
    if (!candidate?.characters?.length) continue;
    try {
      return alignBeats(project, candidate);
    } catch {
      /* try the other representation */
    }
  }
  throw new Error(
    "Không có alignment khớp lời gốc. Phản hồi và audio đã được giữ lại; thử lại sẽ dùng cache, không tạo voice mới.",
  );
}
export function alignBeats(project: Project, alignment: Alignment): Cue[] {
  const text = recordingText(project);
  if (alignment.characters.join("") !== text)
    throw new Error(
      "Alignment khác văn bản đầu vào. Audio đã lưu trong cache; cần căn chỉnh bổ sung.",
    );
  if (
    alignment.characters.length !==
      alignment.character_start_times_seconds.length ||
    alignment.characters.length !== alignment.character_end_times_seconds.length
  )
    throw new Error("Alignment không đủ timestamp.");
  let cursor = 0;
  return narrationGroups(project.beats).flatMap(group=>{
    const first=cursor;
    cursor+=[...spokenVietnamese(group.voice.trim())].length;
    const start=Math.round(alignment.character_start_times_seconds[first]*1000);
    const end=Math.round(alignment.character_end_times_seconds[cursor-1]*1000);
    cursor++;
    const cuts=project.beats.slice(group.i,group.last+1);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end-start<cuts.length)
      throw new Error("Mốc lời đọc không hợp lệ.");
    const total=cuts.reduce((ms,b)=>ms+b.durationMs,0);
    let elapsed=0,left=start;
    return cuts.map((b,i)=>{
      elapsed+=b.durationMs;
      const right=i===cuts.length-1?end:Math.min(end-(cuts.length-i-1),Math.max(left+1,start+Math.round((end-start)*elapsed/total)));
      const cue={startMs:left,endMs:right,text:b.caption};
      left=right;
      return cue;
    });
  });
}

export function srtTime(ms: number): string {
  const n = Math.max(0, Math.round(ms));
  return `${String(Math.floor(n / 3600000)).padStart(2, "0")}:${String(Math.floor(n / 60000) % 60).padStart(2, "0")}:${String(Math.floor(n / 1000) % 60).padStart(2, "0")},${String(n % 1000).padStart(3, "0")}`;
}


// Voice and subtitles have their own tracks. Try moving the video cuts only
// when that edit is valid for every shot, including other uses of its source.
export function syncNarration(p:Project,checkSources:(candidate:Project)=>void,slots?:number[]){
  const proposal={...p,independentCaptions:false,beats:p.beats.map(b=>({...b}))};
  try{
    if(slots)proposal.beats.forEach((b,i)=>{b.durationMs=slots[i];});
    else fitVoiceTimeline(proposal);
    validateTimeline(proposal,true);
    checkSources(proposal);
  }catch{
    const original={...p,independentCaptions:true};
    validateTimeline(original,true);
    checkSources(original);
    p.independentCaptions=true;
    return;
  }
  p.beats=proposal.beats;
  delete p.independentCaptions;
}

// Place cuts in the pauses of the original recording. Reserve enough source
// for later shots before trimming earlier ones. Subtitles always follow audio.
export function cutToRecording(p:Project,shots:Shot[],check:(q:Project)=>void){
  const cues=p.captionCues, body=p.voiceDurationMs;
  const n=p.beats.length;
  if(!body || !cues || !n || cues.length!==n || body<100*n)
    throw new Error("Thiếu mốc lời đọc hoặc bản thu quá ngắn để chia cảnh.");
  const duration=(body+(p.outro?p.outroDurationMs||0:0))/1000;
  if(duration>600)throw new Error("Bản thu và outro vượt giới hạn 10 phút.");
  const local=projectShots(p.assets,shots);
  const available=p.beats.map(b=>{
    const a=p.assets.find(a=>a.id===b.assetId);
    if(!a || a.kind==="image")return body;
    const shot=local.find(s=>s.file===a.path && s.startMs<=b.sourceInMs && s.endMs>b.sourceInMs);
    const next=p.avoidRepeatedShots===false?[]:p.beats.filter(x=>x.assetId===b.assetId&&x.sourceInMs>b.sourceInMs).map(x=>x.sourceInMs);
    const limit=Math.min(a.durationMs,...next)-b.sourceInMs;
    return Math.min(limit,shot?Math.max(b.durationMs,shot.endMs-b.sourceInMs):limit);
  });
  const suffix=[...available,0];
  for(let i=n-1;i>=0;i--)suffix[i]+=suffix[i+1];
  if(suffix[0]<body || available.some(ms=>ms<100))
    throw new Error("Các đoạn hình đã chọn chưa đủ cho bản thu gốc. Bản thu đã được lưu.");
  let start=0;
  const beats=p.beats.map((b,i)=>{
    const ideal=i===n-1?body:Math.round((cues[i].endMs+cues[i+1].startMs)/2);
    const min=Math.max(start+100,body-suffix[i+1]);
    const max=Math.min(start+available[i],body-100*(n-i-1));
    const end=Math.max(min,Math.min(max,ideal));
    const durationMs=end-start;
    start=end;
    return {...b,durationMs};
  });
  // The final alignment timestamp may exceed the measured MP3 by a few frames.
  const captionCues=cues.map((c,i)=>i===n-1?{...c,endMs:Math.min(c.endMs,body)}:c);
  const q={...p,duration,beats,captionCues,independentCaptions:true,output:undefined,outputNotice:undefined};
  validateTimeline(q,true);
  check(q);
  const totals:number[]=[];
  beats.forEach((b,i)=>{
    if(!i || b.sectionStart || b.planSegment!==beats[i-1].planSegment)totals.push(0);
    totals[totals.length-1]+=b.durationMs;
  });
  if(q.scenePlan?.length===totals.length)q.scenePlan=q.scenePlan.map((row,i)=>({...row,seconds:totals[i]/1000}));
  q.flags=q.flags.filter(f=>!f.startsWith("Tự cân voice:")&&!f.startsWith("Căn lời tự động"));
  Object.assign(p,q);
}
