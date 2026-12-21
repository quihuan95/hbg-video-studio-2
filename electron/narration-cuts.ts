import {randomUUID} from "node:crypto";
import {narrationGroups} from "../shared/narration";
import {visualSearch} from "../shared/visual-search";
import {searchKey} from "../shared/stock-labels";
import {voiceSignature,type Project,type Beat,type Asset} from "../shared/types";
import type {Shot} from "../shared/analyzer";

// Keep the ordering of the spoken ideas. Prefer punctuation and conjunctions
// near each timing boundary, without splitting the actual script or subtitle.
function ideas(text:string){
  return text.split(/[,;:!?.…\n→]+|\s+(?:và|rồi|sau đó|đến|hay|đan xen|cũng như|tiếp theo)\s+/iu)
    .map(s=>s.trim()).filter(Boolean);
}
export function narrationPlan(beat:Beat){
  const voice=beat.voice.trim(),visual=beat.sceneDescription||"";
  if(!voice||beat.durationMs<2600||/mot cu may|khong cat canh|one shot|lien mach khong cat/.test(searchKey(visual)))return undefined;
  const words=voice.split(/\s+/);
  const lines=ideas(voice);
  const views=ideas(visual.split(/[.;]/)[0]);
  const count=Math.min(5,Math.floor(beat.durationMs/1250),
    Math.max(lines.length,views.length,Math.ceil(words.length/8),Math.round(beat.durationMs/2400)));
  if(count<2)return undefined;
  let offset=0;
  const pauses=lines.slice(1).map(line=>{
    const next=voice.indexOf(line,offset+1);
    offset=next;
    const preceding=voice.slice(0,next).trim().split(/\s+/).length;
    return Math.round(beat.durationMs*preceding/words.length);
  });
  return {count,words,views,pauses};
}

type Choice={asset:Asset;shot:Shot};
type Plan=NonNullable<ReturnType<typeof narrationPlan>>;
function slots(plan:Plan,ms:number,count:number){
  let start=0,from=0;
  return Array.from({length:count},(_,i)=>{
    const target=Math.round((i+1)*ms/count);
    const pause=plan.pauses.filter(p=>p>=start+1100 && ms-p>=(count-i-1)*1100 && Math.abs(p-target)<ms/count*0.32)
      .sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))[0];
    const end=i===count-1?ms:Math.max(start+1100,Math.min(ms-1100*(count-i-1),pause??target));
    const to=Math.round(end/ms*plan.words.length);
    const spoken=plan.words.slice(from,to).join(" ");
    const view=plan.views.slice(Math.floor(i*plan.views.length/count),Math.ceil((i+1)*plan.views.length/count)).join(" ");
    const speechScore=visualSearch(spoken),viewScore=visualSearch(view);
    const duration=end-start;
    start=end;from=to;
    return {duration,score:(s:Shot)=>speechScore(s)*3+viewScore(s)*2};
  });
}

// First reserve a complete picture for every line. Only unused shots may add
// angles, so expanding the opening cannot take the only match for a later line.
export function expandNarration(p:Project,eligible:Set<string>,choices:Choice[],used:Set<string>,
  blocked?: (file:string,start:number,duration:number)=>boolean,preferred?:Set<string>){
  const groups=narrationGroups(p.beats);
  const original=p.beats;
  const replacements=new Map<string,Beat[]>();
  let budget=500-original.length;
  for(const g of groups){
    const b=original[g.i];
    if(g.i!==g.last||!eligible.has(b.id)||b.placeholderFor||b.missingFootage||!b.assetId||budget<=0)continue;
    const plan=narrationPlan(b);
    if(!plan)continue;
    const anchor=choices.find(c=>c.asset.id===b.assetId&&c.shot.startMs<=b.sourceInMs&&c.shot.endMs>b.sourceInMs);
    if(!anchor)continue;
    const visual=visualSearch(b.sceneDescription||"",b.sceneCodes);
    const speech=visualSearch(b.voice,b.sceneCodes);
    const pool=choices.flatMap(c=>{
      const {asset,shot}=c;
      if(used.has(shot.sceneId||shot.hash))return [];
      const capacity=asset.kind==="image"?b.durationMs:Math.min(shot.endMs,asset.durationMs)-shot.startMs;
      const base=visual(shot)+speech(shot);
      if(!base||capacity<1100)return [];
      return [{...c,capacity,base}];
    });
    for(let n=Math.min(plan.count,budget+1,pool.length+1);n>=2;n--){
      const parts=slots(plan,b.durationMs,n);
      const picks=new Map<number,Choice>();
      const anchorIndex=parts.map((s,i)=>({i,score:s.score(anchor.shot)})).sort((a,b)=>b.score-a.score)[0].i;
      picks.set(anchorIndex,anchor);
      const ranked=parts.flatMap((part,i)=>i===anchorIndex?[]:pool.flatMap(c=>{
        if(c.capacity<part.duration)return [];
        const priority=Number(!!preferred?.has(c.asset.id));
        return [{i,c,priority,score:part.score(c.shot)*4+c.base}];
      })).sort((a,b)=>b.priority-a.priority||b.score-a.score);
      for(const {i,c} of ranked){
        if(picks.has(i))continue;
        const {asset,shot}=c;
        if([...picks.values()].some(x=>(x.shot.sceneId||x.shot.hash)===(shot.sceneId||shot.hash) ||
          (x.shot.hash===shot.hash && (asset.kind==="image"||x.shot.startMs<shot.endMs&&shot.startMs<x.shot.endMs))))continue;
        if(blocked?.(asset.path,shot.startMs,parts[i].duration))continue;
        picks.set(i,c);
        if(picks.size===n)break;
      }
      if(picks.size!==n)continue;
      const segment=b.planSegment||"Phân đoạn "+(g.i+1);
      replacements.set(b.id,parts.map(({duration},i)=>{
        const choice=picks.get(i)!;
        used.add(choice.shot.sceneId||choice.shot.hash);
        return {...b,id:i?randomUUID():b.id,durationMs:duration,assetId:choice.asset.id,
          sourceInMs:choice===anchor?b.sourceInMs:choice.shot.startMs,
          planSegment:segment,sectionStart:i===0,voice:i?"":b.voice,caption:i?"":b.caption,overlay:i?"":b.overlay};
      }));
      budget-=n-1;break;
    }
  }
  if(replacements.size)p.beats=original.flatMap(b=>replacements.get(b.id)??[b]);
  return replacements.size;
}

// An unchanged recording remains valid when only picture boundaries changed.
export function keepRecording(p:Project,before:Beat[]){
  if(p.beats.length===before.length)return;
  const old={...p,beats:before};
  if(p.voiceSignature===voiceSignature(old))p.voiceSignature=voiceSignature(p);
  const cues=p.captionCues;
  if(!cues||cues.length!==before.length)return;
  p.independentCaptions=true;
  let index=0;
  p.captionCues=before.flatMap((b,i)=>{
    const cue=cues[i];
    let elapsed=0;
    const result=[];
    const at=(ms:number)=>cue.startMs+Math.round(ms*(cue.endMs-cue.startMs)/b.durationMs);
    while(elapsed<b.durationMs && index<p.beats.length){
      const part=p.beats[index++];
      result.push({startMs:at(elapsed),endMs:at(elapsed+part.durationMs),text:part.caption});
      elapsed+=part.durationMs;
    }
    return result;
  });
}
