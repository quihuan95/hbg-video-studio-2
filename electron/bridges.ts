import path from "node:path";
import {randomUUID} from "node:crypto";
import {framingFilter} from "../shared/framing";
import type {Bridge} from "../shared/mix";
import {visualBridges,visualProject} from "../shared/scene-review";
import {timeline,type Project} from "../shared/types";

export type MakeBridges=(p:Project,dir:string)=>Promise<Bridge[]>;
export async function renderBridges(p:Project,dir:string,run:(args:string[])=>Promise<string>){
  const beats=timeline(visualProject(p)), list=visualBridges(p);
  const w=p.ratio==="16:9"?1920:1080,h=p.ratio==="9:16"?1920:1080;
  for(const cut of list){
    const args=["-y"], filters:string[]=[];
    const left=beats[cut.index].timelineInMs-cut.start;
    for(const j of [0,1]){
      const b=beats[cut.index-1+j], a=p.assets.find(a=>a.id===b.assetId)!;
      const ms=j?600-left:left;
      if(a.kind==="image")args.push("-loop","1");
      else args.push("-ss",String((b.sourceInMs+(j?0:b.durationMs-ms))/1000));
      args.push("-t",String(ms/1000),"-i",a.path);
      const frame=framingFilter(w,h,a.placeholder?"crop":p.backgroundFill,a.kind==="video")
        .replace("[0:v]","["+j+":v]").replace(/\[(back|front|blur|sharp)\]/g,"[$1"+j+"]").replace(/\[v\]$/,"");
      let op=",format=yuv420p,setpts=(PTS-STARTPTS)*600/"+ms+",fps=30,tpad=stop_mode=clone:stop_duration=0.5,trim=end_frame=18,setpts=N/(30*TB)";
      if(cut.mode==="zoom")op+=",zoompan=z='"+(j?"1.08-0.08*on/17":"1+0.08*on/17")+"':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s="+w+"x"+h+":fps=30";
      if(cut.mode==="fade")op+=j?",fade=in:9:8":",fade=out:0:9";
      filters.push(frame+op+"[side"+j+"]");
    }
    const weight=cut.mode==="fade"?"if(lt(T,0.3),A,B)":"A*(1-min(T*30/17,1))+B*min(T*30/17,1)";
    filters.push("[side0][side1]blend=all_expr='"+weight+"',setsar=1[v]");
    cut.file=path.join(dir,cut.mode+"-"+randomUUID()+".mp4");
    await run([...args,"-filter_complex",filters.join(";"),"-map","[v]","-an","-frames:v","18","-c:v","libx264","-crf","18","-preset","fast","-pix_fmt","yuv420p",cut.file]);
  }
  return list;
}
