import { bridges,hasSound,isTour,musicFor } from "./mix";
export {hasSound} from "./mix";
import { onScreenCues } from "./sections";
import { timeline, type Project } from "./types";

export type SoundClip = {track:string; file:string; start:number; duration:number; gain:number};
export function soundPlan(p:Project):SoundClip[] {
  if (!hasSound(p) || !p.beats.length) return [];
  const beats = timeline(p);
  const end = beats[beats.length-1].timelineOutMs;
  const tour=isTour(p);
  const sync=new Map(bridges(p).map(c=>[c.index,c.center]));
  const clips:SoundClip[] = [{track:"Nhạc nền",file:musicFor(p).file,start:0,duration:end,gain:.5}];
  function add(track:string,file:string,start:number,len:number,gain:number) {
    const duration=Math.min(len,end-start);
    if(duration>=len*.6) clips.push({track,file:file+".wav",start,duration,gain});
  }
  if(tour) add("Không gian","Wind",0,8000,.1);
  const titles=new Set(onScreenCues(p).map(c=>c.startMs));
  let lastCut=0, lastTitle=-15000, cuts=0;
  for(const [i,b] of beats.entries()){
    const t=sync.get(i)??b.timelineInMs;
    const closing=i===beats.length-1 && t>=4000 && t-lastCut>=1800 && b.sectionStart!==false;
    if(p.sfxChoice){
      const fx=p.sfxChoice;
      if(i && (sync.has(i)||(!sync.size && b.sectionStart!==false)) && t-lastCut>=Math.min(fx.duration,2500)+200){
        const start=Math.max(0,t-Math.min(300,Math.round(fx.duration*.5)));
        clips.push({track:"Chuyển cảnh",file:fx.file,start,duration:Math.min(fx.duration,2500,end-start),gain:.24});
        lastCut=t;
      }
    }else if(closing) add("Chuyển cảnh","05-Glass",t,1350,.16);
    else if(t-lastCut>=5500 && end-t>1800 && b.sectionStart!==false){
      if(!tour && cuts%3===0) add("Chuyển cảnh","03-Low-pulse",t,800,.26);
      else if(cuts%2) add("Chuyển cảnh","02-Soft-slide",t-160,280,.24);
      else add("Chuyển cảnh","01-Air",t-320,560,.29);
      lastCut=t;
      cuts++;
    }
    if(titles.has(b.timelineInMs) && t-lastTitle>=15000 && !closing){
      add("Nhấn chữ","04-Soft-tick",b.timelineInMs+30,150,.14);
      lastTitle=t;
    }
  }
  if(p.outro && /(^|[\\/])OUTRO 9x16 3s\.mp4$/i.test(p.outro) && p.outroDurationMs)
    clips.push({track:"Logo HBG",file:"06-Logo.wav",start:end,duration:Math.min(3033,p.outroDurationMs),gain:.24});
  // Leave the approved music and logo tone intact. Keep accents behind speech.
  for(const c of clips)if(c.track!=="Nhạc nền" && c.track!=="Logo HBG")c.gain*=.3;
  return clips;
}
