import {timeline,voiceSignature,type Project,type Beat} from "./types";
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

export function narrationCues(p:Project){
  const aligned=p.captionCues?.length===p.beats.length && (!p.voicePath || p.voiceSignature===voiceSignature(p));
  const cuts=timeline(p);
  return narrationGroups(p.beats).flatMap((g,index)=>{
    const chunks = timedSubtitleGroup(p,index,g)?.cues;
    if (chunks?.length) return chunks.filter(cue=>cue.text.trim());
    return [{
    startMs:aligned?p.captionCues![g.i].startMs:cuts[g.i].timelineInMs,
    endMs:aligned?p.captionCues![g.last].endMs:cuts[g.last].timelineOutMs,
    text:g.caption
    }];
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
