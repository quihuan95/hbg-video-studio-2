import {stat} from "node:fs/promises";
import path from "node:path";
import {usableForScript,type Shot} from "../shared/analyzer";
import type {Project,PlanPick} from "../shared/types";
import type {SceneDefinition,PlanRow} from "../shared/scene-library";

type Blocked=(file:string,start:number,ms:number)=>{startMs:number;endMs:number}|undefined;
type Candidate=PlanPick & {codes:string[];maxMs:number;description:string;group:string;hash:string};
export async function footageOptions(p:Project,shots:Shot[],library:SceneDefinition[],blocked:Blocked,signal?:AbortSignal){
  const known=new Set(library.map(x=>x.code));
  const sources=new Map<string,Shot[]>();
  for(const s of shots){
    if(!usableForScript(s))continue;
    for(const k of [s.hash,s.file.toLowerCase()]){
      if(!sources.has(k))sources.set(k,[]);
      sources.get(k)!.push(s);
    }
  }
  const seen=new Set<string>();
  const options:Candidate[]=[];
  for(const a of p.assets){
    signal?.throwIfAborted();
    if(a.error||a.placeholder)continue;
    const hash=path.basename(a.thumbnail||"").match(/^([a-f0-9]{64})\.jpg$/i)?.[1];
    const matches=sources.get(hash||a.path.toLowerCase());
    if(!matches?.length)continue;
    const info=await stat(a.path).catch(()=>undefined);
    if(!info?.isFile()||!info.size)continue;
    for(const s of matches){
      if(seen.has(s.id))continue;
      const semantic=s.semantic!;
      const codes=semantic.tags.map(t=>t.trim().toUpperCase()).filter(t=>known.has(t));
      if(!codes.length)continue;
      let startMs=a.kind==="image"?0:s.startMs;
      const end=a.kind==="image"?600000:Math.min(s.endMs,a.durationMs);
      // Keep the longest eligible interval, even when a previous export used part of this shot.
      let best=0,begin=startMs;
      while(startMs<end){
        const conflict=blocked(a.path,startMs,end-startMs);
        if(!conflict){
          if(end-startMs>best){best=end-startMs;begin=startMs;}
          break;
        }
        if(a.kind==="image")break;
        const atStart=blocked(a.path,startMs,1);
        if(atStart){
          if(atStart.endMs<=startMs)break;
          startMs=atStart.endMs;
          continue;
        }
        let lo=1,hi=Math.floor(end-startMs);
        while(lo<hi){
          const mid=Math.ceil((lo+hi)/2);
          if(blocked(a.path,startMs,mid))hi=mid-1;
          else lo=mid;
        }
        if(lo>best){best=lo;begin=startMs;}
        startMs+=lo;
      }
      if(best<100)continue;
      seen.add(s.id);
      options.push({assetId:a.id,shotId:s.id,startMs:begin,maxMs:Math.floor(best),codes,
        description:[s.confirmedContext,semantic.description,...semantic.actions].filter(Boolean).join(" · ").slice(0,160),
        group:s.sceneId||s.hash,hash:s.hash});
    }
  }
  return options;
}

export function footageContext(p:Project,options:Candidate[]){
  const timeline=p.beats.map(b=>({
    segment:b.planSegment,codes:b.sceneCodes,seconds:b.durationMs/1000,voice:b.voice,visuals:b.sceneDescription,
    missing:!!(b.missingFootage||b.placeholderFor||!p.assets.some(a=>a.id===b.assetId&&!a.placeholder&&!a.error))
  }));
  const groups=new Map<string,number>();
  const ordered=options.map((c,i)=>({c,i,used:p.beats.some(b=>b.assetId===c.assetId&&b.sourceInMs>=c.startMs&&b.sourceInMs<c.startMs+c.maxMs)}))
    .sort((a,b)=>Number(b.used)-Number(a.used)||b.c.maxMs-a.c.maxMs);
  // Give each scene code a place before filling remaining space with alternatives.
  const covered=new Set<string>();
  const sources=new Set<string>();
  const priority=ordered.filter(({c})=>{
    const fresh=!sources.has(c.assetId)||c.codes.some(code=>!covered.has(code));
    sources.add(c.assetId);
    for(const code of c.codes)covered.add(code);
    return fresh;
  });
  const available=[];
  let chars=0;
  for(const {c,i} of new Set([...priority,...ordered])){
    if(!groups.has(c.group))groups.set(c.group,groups.size+1);
    const item={shot:i+1,source:p.assets.findIndex(a=>a.id===c.assetId)+1,group:groups.get(c.group),codes:c.codes,maxSeconds:c.maxMs/1000,description:c.description};
    chars+=JSON.stringify(item).length+1;
    if(chars>12000)break;
    available.push(item);
  }
  return {timeline,available,noRepeat:p.avoidRepeatedShots!==false,totalCandidates:options.length};
}

export function checkPicks(p:Project,rows:PlanRow[],picks:PlanPick[],options:Candidate[]){
  if(picks.length!==rows.length)throw new Error("Số đoạn phim chưa khớp kịch bản.");
  const used:{c:Candidate;ms:number}[]=[];
  for(const [i,row] of rows.entries()){
    const pick=picks[i];
    const c=options.find(x=>x.shotId===pick?.shotId&&x.assetId===pick.assetId&&x.startMs===pick.startMs);
    const ms=Math.round(row.seconds*1000);
    if(!c||!c.codes.includes(row.codes.trim().toUpperCase())||ms>c.maxMs||ms<100)
      throw new Error("Cảnh "+(i+1)+" thiếu footage đúng mã hoặc không đủ thời lượng. Hãy yêu cầu rút ngắn hoặc đổi cảnh. Bản dựng cũ vẫn được giữ.");
    if(p.avoidRepeatedShots!==false && used.some(x=>x.c.group===c.group||
        (x.c.hash===c.hash&&x.c.startMs<c.startMs+ms&&c.startMs<x.c.startMs+x.ms)))
      throw new Error("Cảnh "+(i+1)+" trùng đoạn phim đã chọn. Hãy yêu cầu gộp hoặc bỏ cảnh lặp.");
    used.push({c,ms});
  }
}

// Resolve the whole proposal together so one replacement cannot steal a later approved cut.
export function repairFootagePlan(p:Project,input:PlanRow[],preferred:(PlanPick|null|undefined)[],options:Candidate[],allowSplit=true){
  const rows=input.map(r=>({...r,seconds:Math.max(100,Math.round(r.seconds*1000))/1000}));
  const original=rows.map(r=>Math.round(r.seconds*1000));
  const chosen: (Candidate|undefined)[]=rows.map(()=>undefined);
  const refs=preferred.map(pick=>pick?options.find(c=>c.shotId===pick.shotId&&c.assetId===pick.assetId):undefined);
  const codes=rows.map(r=>r.codes.trim().toUpperCase().split(/\s*(?:→|->|\/|HOẶC)\s*/).filter(Boolean));
  const fits=(i:number,c:Candidate)=>codes[i].some(code=>c.codes.includes(code));
  const free=(c:Candidate,ms:number)=>p.avoidRepeatedShots===false || !chosen.some((other,j)=>other&&(
    other.group===c.group || (other.hash===c.hash && other.startMs<c.startMs+ms && c.startMs<other.startMs+Math.round(rows[j].seconds*1000))));
  const order=rows.map((_,i)=>i).sort((a,b)=>original[b]-original[a]);
  for(const i of order){
    const c=refs[i];
    if(c && fits(i,c) && c.maxMs>=original[i] && free(c,original[i]))chosen[i]=c;
  }
  for(const i of order){
    if(chosen[i])continue;
    const ref=refs[i];
    const words=new Set(rows[i].visuals.toLowerCase().match(/[\p{L}\d]{3,}/gu));
    let score=-Infinity,best:Candidate|undefined;
    for(const c of options){
      if(!fits(i,c))continue;
      const ms=Math.min(original[i],c.maxMs);
      if(!free(c,ms))continue;
      const relevance=new Set(c.description.toLowerCase().match(/[\p{L}\d]{3,}/gu)?.filter(w=>words.has(w))).size;
      const rank=(ref?.assetId===c.assetId?1000:0)+(ms===original[i]?200:0)+
        (c===ref?2:0)+Math.min(15,relevance*3)+100*ms/original[i];
      if(rank>score){score=rank;best=c;}
    }
    chosen[i]=best;
    // A valid shot number with a mistyped code can still illustrate the row.
    if(!chosen[i] && ref && free(ref,Math.min(ref.maxMs,original[i]))) chosen[i]=ref;
    if(chosen[i]) rows[i].seconds=Math.min(original[i],chosen[i]!.maxMs)/1000;
  }
  let spare=0;
  rows.forEach((row,i)=>{
    const c=chosen[i];
    if(!c){row.codes=codes[i][0];return;}
    spare+=original[i]-Math.round(row.seconds*1000);
    row.codes=codes[i].find(code=>c.codes.includes(code))||c.codes[0];
    if(!fits(i,c))row.visuals=c.description||row.visuals;
  });
  const additions=new Map<number,number>();
  if(allowSplit && spare>0){
    for(const i of order){
      const first=chosen[i], row=rows[i];
      if(!first || rows.length>=100 || first.maxMs>=original[i] || first.maxMs<700)continue;
      const words=row.voice.trim().split(/\s+/).filter(Boolean);
      if(words.length===1)continue;
      const tail=Math.max(700,original[i]-first.maxMs);
      if(original[i]-tail<700)continue;
      const second=options.find(c=>c.assetId===first.assetId && c.group!==first.group &&
        c.codes.includes(row.codes) && c.maxMs>=tail && free(c,tail));
      if(!second)continue;
      const split=Math.max(1,Math.min(words.length-1,Math.round(words.length*(original[i]-tail)/original[i])));
      additions.set(i,rows.length);
      rows.push({...row,voice:words.slice(split).join(" "),onScreen:"",visuals:second.description||row.visuals,seconds:tail/1000});
      chosen.push(second);
      spare-=original[i]-Math.round(row.seconds*1000);
      row.voice=words.slice(0,split).join(" ");
      row.seconds=(original[i]-tail)/1000;
    }
  }
  // Move lost time to other usable shots, without extending into another cut.
  for(const i of order){
    if(!spare)break;
    const c=chosen[i];
    if(!c)continue;
    let cap=c.maxMs;
    if(p.avoidRepeatedShots!==false)for(const other of chosen)
      if(other?.hash===c.hash && other.startMs>c.startMs)cap=Math.min(cap,other.startMs-c.startMs);
    const ms=Math.round(rows[i].seconds*1000);
    const extra=additions.has(i)?0:Math.min(spare,cap-ms,Math.floor(original[i]*0.4));
    rows[i].seconds=(ms+extra)/1000;
    spare-=extra;
  }
  // A project must last at least five seconds including its outro.
  const bodyStart=p.outro?p.outroDurationMs||0:0;
  let deficit=5000-bodyStart-rows.reduce((n,r)=>n+Math.round(r.seconds*1000),0);
  for(const i of order){
    if(deficit<=0)break;
    const c=chosen[i];
    let cap=c?.maxMs??600000;
    if(c && p.avoidRepeatedShots!==false)for(const other of chosen)
      if(other?.hash===c.hash && other.startMs>c.startMs)cap=Math.min(cap,other.startMs-c.startMs);
    const ms=Math.round(rows[i].seconds*1000);
    const extra=Math.min(deficit,cap-ms);
    rows[i].seconds=(ms+extra)/1000;
    deficit-=extra;
  }
  if(deficit>0 && rows.length){
    const i=order[0];
    chosen[i]=undefined;
    rows[i].seconds=(Math.round(rows[i].seconds*1000)+deficit)/1000;
  }
  const picks=chosen.map(c=>c?{shotId:c.shotId,assetId:c.assetId,startMs:c.startMs}:null);
  const changed=input.flatMap((r,i)=>!chosen[i] || chosen[i]!==refs[i] || rows[i].codes!==r.codes || rows[i].seconds!==r.seconds?[i+1]:[]);
  const sequence=input.flatMap((_,i)=>additions.has(i)?[i,additions.get(i)!]:[i]);
  const orderedRows=sequence.map(i=>rows[i]);
  const orderedPicks=sequence.map(i=>picks[i]);
  const missing=orderedPicks.flatMap((c,i)=>!c?[i+1]:[]);
  const total=rows.reduce((n,r)=>n+Math.round(r.seconds*1000),p.outro?p.outroDurationMs||0:0);
  checkPicks(p,rows.filter((_,i)=>!!picks[i]),picks.filter((x):x is PlanPick=>!!x),options);
  return {rows:orderedRows,picks:orderedPicks,changed,missing,duration:total/1000};
}
