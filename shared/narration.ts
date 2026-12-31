import {timeline,voiceSignature,type Project,type Beat,type Cue} from "./types";
import {spokenVietnamese} from "./pronunciation";

export function narrationGroups(beats:Beat[]){
  const groups:{i:number;last:number;voice:string;caption:string}[]=[];
  for(const [i,b] of beats.entries()){
    const prev=groups.at(-1);
    if(prev && b.planSegment && !b.sectionStart && beats[i-1].planSegment===b.planSegment){
      prev.last=i;
      for(const key of ["voice","caption"] as const){
        if(b[key])prev[key]=prev[key]?prev[key].trimEnd()+" "+b[key].trimStart():b[key];
      }
    }else groups.push({i,last:i,voice:b.voice,caption:b.caption});
  }
  return groups;
}

export type NarrationGroup=ReturnType<typeof narrationGroups>[number];
export function editNarration(beats:Beat[],group:NarrationGroup,field:"voice"|"caption",value:string){
  return beats.map((b,i)=>i<group.i||i>group.last?b:{...b,[field]:i===group.i?value:""});
}

export function recordingText(p:Project){
  const groups=narrationGroups(p.beats);
  if(!groups.length||groups.some(g=>!g.voice.trim()))throw new Error("Mỗi phân đoạn cần có lời đọc trước khi tạo voice.");
  return groups.map(g=>spokenVietnamese(g.voice.trim())).join(" ");
}

export function timedSubtitleGroup(p:Project, index:number, group:NarrationGroup) {
  if (!p.voicePath || p.voiceSignature !== voiceSignature(p) ||
      p.englishSubtitles?.voicePath !== p.voicePath) return;
  return p.englishSubtitles.groups.find(entry=>entry.index===index && entry.voice===group.voice.trim());
}

// Keep offsets into the original text so voice timestamps still include whitespace.
export function subtitleSpans(text:string, phrases=false) {
  const marks=phrases ? /[,.!?;:…]+[”’"'»)\]]*|\n+/gu : /[.!?…。！？]+[”’"'»)\]]*|\n+/gu;
  const spans:[number,number][]=[];
  let start=0;
  for(const match of text.matchAll(marks)){
    const at=match.index, end=at+match[0].length;
    if(/^[.,]$/.test(match[0]) && /\d/.test(text[at-1]||"") && /\d/.test(text[end]||""))continue;
    if(match[0]==="." && !phrases){
      // Keep titles and dotted abbreviations together without swallowing "A. B."
      const before=text.slice(start,at),after=text.slice(end);
      if(/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|e\.g|i\.e)$/u.test(before) && /^[ \t]*\p{L}/u.test(after))continue;
      if(/\b[A-Za-z]$/.test(before) && /^[A-Za-z]\./.test(after))continue;
      if(/\b(?:[A-Z]\.)+[A-Z]$/.test(before) && /^[ \t]+\p{Ll}/u.test(after))continue;
      if(/\w$/.test(before) && (/^(?:com|org|net|vn|io|co|edu|gov)\b/i.test(after) || /\bwww$/i.test(before)))continue;
    }
    if(!text.slice(start,end).trim())continue;
    spans.push([start,end]);
    start=end;
  }
  if(text.slice(start).trim())spans.push([start,text.length]);
  return spans;
}

export function splitSubtitleCue(cue:Cue, spoken?:Cue[]):Cue[]{
  const spans=subtitleSpans(cue.text);
  if(spans.length<2)return [cue];
  const lines=spans.map(([start,end])=>cue.text.slice(start,end).trim());
  if(spoken?.length===lines.length && spoken[0].startMs>=cue.startMs && spoken.at(-1)!.endMs<=cue.endMs)
    return spoken.map((part,i)=>({...part,text:lines[i]}));
  // The sheet can have a different sentence count, or no cached word timings.
  const duration=cue.endMs-cue.startMs;
  if(duration<lines.length)return [cue];
  const total=lines.reduce((sum,line)=>sum+line.length,0);
  let elapsed=0,left=cue.startMs;
  return lines.map((text,i)=>{
    elapsed+=text.length;
    const right=Math.min(cue.endMs-(lines.length-1-i),Math.max(left+1,cue.startMs+Math.round(duration*elapsed/total)));
    const part={startMs:left,endMs:right,text};
    left=right;
    return part;
  });
}

export function narrationCues(p:Project){
  const aligned=p.captionCues?.length===p.beats.length && (!p.voicePath || p.voiceSignature===voiceSignature(p));
  const cuts=timeline(p);
  return narrationGroups(p.beats).flatMap((g,index)=>{
    const chunks = timedSubtitleGroup(p,index,g)?.cues;
    if (chunks?.length) return chunks.filter(cue=>cue.text.trim()).flatMap(cue=>splitSubtitleCue(cue));
    return splitSubtitleCue({
      startMs:aligned?p.captionCues![g.i].startMs:cuts[g.i].timelineInMs,
      endMs:aligned?p.captionCues![g.last].endMs:cuts[g.last].timelineOutMs,
      text:g.caption
    });
  });
}

// Removing one picture must not remove part of a shared sentence.
export function removePicture(beats:Beat[],index:number){
  const group=narrationGroups(beats).find(g=>index>=g.i&&index<=g.last);
  const next=beats.filter((_,i)=>i!==index);
  if(!group||group.i===group.last)return next;
  for(let i=group.i;i<group.last;i++){
    const first=i===group.i;
    next[i]={...next[i],voice:first?group.voice:"",caption:first?group.caption:"",
      sectionStart:first?beats[group.i].sectionStart:false,overlay:first?beats[group.i].overlay:next[i].overlay};
  }
  return next;
}
