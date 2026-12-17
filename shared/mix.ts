import {timeline,type Project} from "./types";
export type AudioItem={file:string;name:string;kind:"music"|"sfx";duration:number;bpm?:number;phase?:number;url?:string};
export const builtins:AudioItem[]=[
  {file:"07-Da-Lat-96bpm.wav",name:"Đà Lạt · Tour",kind:"music",duration:50000,bpm:96},
  {file:"Event-120bpm.wav",name:"Sự kiện",kind:"music",duration:40000,bpm:120},
  ...(["01-Air","02-Soft-slide","03-Low-pulse","04-Soft-tick","05-Glass","06-Logo","Wind"].map((id,i)=>({
    file:id+".wav",name:["Gió lướt","Trượt nhẹ","Nhịp trầm","Chạm nhẹ","Chuông kính","Logo HBG","Gió nền"][i],
    kind:"sfx" as const,duration:[560,280,800,150,1350,3033,8000][i]
  })))
];
export const hasSound=(p:Project)=>p.soundEnabled??(!p.musicPath && p.musicEnabled!==false);
export const isTour=(p:Project)=>p.category==="tour"||/tour|du lịch/i.test(p.genre||"")||p.beats.some(b=>b.sceneCodes?.some(c=>/^TR\d/i.test(c)));
export const musicFor=(p:Project)=>p.musicChoice??builtins[isTour(p)?0:1];
export type Bridge={index:number;start:number;center:number;mode:"fade"|"zoom"|"dissolve";file?:string};
export function bridges(p:Project){
  const result:Bridge[]=[];
  if(p.transition==="cut")return result;
  const song=musicFor(p);
  let last=-5000;
  const beats=timeline(p);
  for(const [i,b] of beats.entries()){
    const t=b.timelineInMs;
    if(!i||b.durationMs<800||beats[i-1].durationMs<800)continue;
    const auto=!p.transition||p.transition==="auto";
    if(auto && (b.sectionStart===false||t-last<3200))continue;
    let center=t;
    if(hasSound(p)&&p.beatSync!==false&&song.bpm){
      const period=60000/song.bpm, origin=t-t%song.duration+(song.phase||0);
      const nearest=Math.round(origin+Math.round((t-origin)/period)*period);
      if(Math.abs(nearest-t)<=125)center=nearest;
    }
    const mode=auto?(i===beats.length-1 && beats.length>2?"fade":result.length%3===1?"zoom":"dissolve"):p.transition!;
    if(mode!=="auto")result.push({index:i,start:center-300,center,mode});
    last=t;
  }
  return result;
}
