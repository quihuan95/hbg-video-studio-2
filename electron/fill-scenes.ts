import {expandNarration,keepRecording} from "./narration-cuts";
import {randomUUID} from "node:crypto";
import {visualSearch} from "../shared/visual-search";
import {searchKey} from "../shared/stock-labels";
import { projectShots, usableForScript, type Shot } from "../shared/analyzer";
import { sceneDescription } from "../shared/scene-description";
import type { Beat, Project } from "../shared/types";

// This operation only receives saved shot records. It has no analyzer or provider dependency.
export function fillMissingScenes(project: Project, shots: Shot[], blocked?: (file:string,start:number,duration:number)=>boolean, preferred?:Set<string>, labels?:Map<string,string[]>,beatId?:string,recut=false) {
  const before=project.beats.slice();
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
    return [{shot,asset}];
  });
  const plans = (recut?[]:pending).filter(b=>!beatId || b.id===beatId).map(beat => {
    const visual = beat.sceneDescription || beat.placeholderFor?.suggestedFootage || beat.missingFootage?.suggestedFootage || beat.voice;
    const relevance=visualSearch(visual,beat.sceneCodes);
    const spoken=visualSearch(beat.voice,beat.sceneCodes);
    const montage=/montage|cat nhanh/.test(searchKey(visual));
    const context=" "+searchKey([visual,beat.planSegment,beat.voice,project.title,project.genre].join(" "))+" ";
    const options = candidates.flatMap(c => {
      const score=relevance(c.shot)+spoken(c.shot);
      if(!score)return [];
      const capacity=c.asset.kind==="image"?beat.durationMs:Math.min(c.shot.endMs,c.asset.durationMs)-c.shot.startMs;
      if(capacity<Math.min(600,beat.durationMs))return [];
      const matched=labels?.get(c.asset.path)?.filter(l=>searchKey(l).length>=2 && context.includes(" "+searchKey(l)+" ")).length??0;
      return [{...c,capacity,score:score+matched*5}];
    }).sort((a,b)=>Number(!!preferred?.has(b.asset.id))-Number(!!preferred?.has(a.asset.id)) || b.score-a.score || b.capacity-a.capacity);
    return {beat,options,montage};
  }).sort((a,b)=>a.options.length-b.options.length);
  let filled = 0;
  for(const {beat,options,montage} of plans){
    type Cut=typeof options[number] & {ms:number};
    const total=beat.durationMs;
    const cuts:Cut[]=[];
    const available=(c:typeof options[number],ms:number)=>{
      const {asset,shot}=c;
      if(noRepeat && (used.has(shot.sceneId||shot.hash) || occupied.get(asset.path)?.some(b=>asset.kind==="image" ||
        (shot.startMs<b.sourceInMs+b.durationMs && b.sourceInMs<shot.startMs+ms))))return false;
      if(cuts.some(x=>(x.shot.sceneId||x.shot.hash)===(shot.sceneId||shot.hash) ||
        (x.shot.hash===shot.hash && x.shot.startMs<shot.startMs+ms && shot.startMs<x.shot.startMs+x.ms)))return false;
      return !blocked?.(asset.path,shot.startMs,ms);
    };
    const single=()=>options.find(c=>c.capacity>=total && available(c,total));
    const full=montage?undefined:single();
    if(full)cuts.push({...full,ms:total});
    else {
      let left=total;
      for(const c of options){
        let ms=Math.min(left,c.capacity,montage?1600:total);
        if(left>ms && left-ms<600)ms=left-600;
        if(ms<600 || !available(c,ms))continue;
        cuts.push({...c,ms});
        left-=ms;
        if(!left)break;
      }
      if(left){
        cuts.length=0;
        const fallback=single();
        if(!fallback)continue;
        cuts.push({...fallback,ms:total});
      }
    }
    if(project.beats.length+cuts.length-1>500)continue;
    const description=sceneDescription(beat);
    const segment=beat.planSegment || (cuts.length>1?"Phân đoạn "+(project.beats.indexOf(beat)+1):undefined);
    const parts=cuts.map(({asset,shot,ms},i)=>{
      const part:Beat={...beat,planSegment:segment,id:i?randomUUID():beat.id,sectionStart:i?false:beat.sectionStart,
        voice:i?"":beat.voice,caption:i?"":beat.caption,overlay:i?"":beat.overlay,
        sceneDescription:description,assetId:asset.id,sourceInMs:shot.startMs,durationMs:ms};

      delete part.usePlaceholder;
      delete part.missingFootage;delete part.placeholderFor;delete part.placeholderSource;
      used.add(shot.sceneId||shot.hash);
      occupied.set(asset.path,[...(occupied.get(asset.path)||[]),part]);
      return part;
    });
    project.beats.splice(project.beats.indexOf(beat),1,...parts);
    filled++;
  }
  const eligible=new Set((recut?before:plans.map(plan=>plan.beat)).map(b=>b.id));
  const expanded=expandNarration(project,eligible,candidates,used,blocked,preferred);
  keepRecording(project,before);
  if(recut)filled=expanded;
  if (filled) { project.output=undefined; project.outputNotice=undefined; }
  const missing = project.beats.flatMap((b,i) => b.missingFootage || b.placeholderFor || !byId.has(b.assetId) ? [i+1] : []);
  return {project,filled,remaining:missing.length,missing};
}


// Repair already-saved overlaps without changing beat IDs, speech or timing.
export function replaceOverlaps(p:Project,shots:Shot[],blocked:(file:string,start:number,duration:number)=>boolean){
  if(p.avoidRepeatedShots===false)return 0;
  const assets=new Map(p.assets.filter(a=>!a.error&&!a.placeholder).map(a=>[a.id,a]));
  const local=projectShots(p.assets,shots);
  const taken=new Set<string>();
  const conflicts:Beat[]=[];
  for(const b of p.beats){
    const asset=assets.get(b.assetId);
    if(!asset || b.placeholderFor || b.missingFootage)continue;
    const keys=local.filter(s=>s.file===asset.path && (asset.kind==="image" ||
      (s.startMs<b.sourceInMs+b.durationMs && b.sourceInMs<s.endMs))).map(s=>s.sceneId||s.hash);
    if(keys.some(k=>taken.has(k)))conflicts.push(b);
    else keys.forEach(k=>taken.add(k));
  }
  if(!conflicts.length)return 0;
  const trial={...p,beats:p.beats.map(b=>conflicts.includes(b)?{...b,assetId:""}:b)};
  for(const b of conflicts){
    const rank=visualSearch(sceneDescription(b),b.sceneCodes);
    const options=local.filter(s=>usableForScript(s)&&!taken.has(s.sceneId||s.hash)&&rank(s))
      .sort((a,b)=>rank(b)-rank(a));
    const replacement=options.find(s=>{
      const a=p.assets.find(a=>a.path===s.file);
      return a && (a.kind==="image" || Math.min(s.endMs,a.durationMs)-s.startMs>=b.durationMs)
        && !blocked(s.file,s.startMs,b.durationMs);
    });
    if(!replacement)return 0;
    taken.add(replacement.sceneId||replacement.hash);
    Object.assign(trial.beats.find(x=>x.id===b.id)!,{
      assetId:p.assets.find(a=>a.path===replacement.file)!.id,sourceInMs:replacement.startMs
    });
  }
  p.beats=trial.beats;
  delete p.output;
  p.flags.push("Đã tự thay "+conflicts.length+" đoạn trùng bằng footage đã phân tích trong dự án.");
  return conflicts.length;
}
