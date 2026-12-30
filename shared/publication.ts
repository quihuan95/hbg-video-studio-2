import type {Project} from "./types";
import {titleOnly} from "./scene-library";

const compact=(s:string)=>s.replace(/\s+/g," ").trim();
function shorten(s:string,n:number){
  if(s.length<=n)return s;
  return s.slice(0,n-1).replace(/\s+\S*$/,"")+"…";
}
export function postFileName(title:string,id:string){
  const safe=title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g," ").replace(/\s+/g," ").slice(0,72).trim()||"Video";
  return "HBG - "+safe+" - "+id.slice(0,8).toUpperCase();
}

export function publication(p:Project){
  const highlights=(p.scenePlan??[]).map(r=>compact(titleOnly(r.onScreen||""))).filter(Boolean);
  const voice=compact(p.beats.map(b=>b.voice).join(" ") || (p.scenePlan??[]).map(r=>r.voice).join(" "));
  const lines=voice.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g)?.map(compact).filter(Boolean)??[];
  const intro=lines[0]||voice;
  const topic=intro.match(/^([^:]{3,38}):\s+/)?.[1];
  const hook=highlights[0]||intro;
  const headline=topic && !hook.toLowerCase().includes(topic.toLowerCase())?topic+" · "+hook:hook;
  const title=p.postTitle??shorten(compact(p.title)||headline||"Video mới",96);
  const summary=lines.length>3?[lines[0],lines[1],lines.at(-1)!]:lines;
  const description=p.postDescription??shorten([...new Set(summary)].join("\n\n")||voice||highlights.join("\n")||title,5000);
  return {title,description};
}
