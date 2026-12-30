import {nativeImage} from "electron";
import {promises as fs,constants} from "node:fs";
import path from "node:path";
import {createHash,randomUUID} from "node:crypto";
import type {Project} from "../shared/types";
import {publication} from "../shared/publication";

function contrast(file:string){
  const image=nativeImage.createFromPath(file);
  if(image.isEmpty())return -1;
  const pixels=image.resize({width:48,height:48}).toBitmap();
  let sum=0,squares=0;
  for(let i=0;i<pixels.length;i+=4){
    const y=.114*pixels[i]+.587*pixels[i+1]+.299*pixels[i+2];
    sum+=y;squares+=y*y;
  }
  const count=pixels.length/4,mean=sum/count;
  return Math.sqrt(Math.max(0,squares/count-mean*mean))-Math.abs(124-mean)*.24;
}

function coverTitle(title:string,w:number,h:number){
  const clean=title.replace(/[{}\\\r\n]/g," ").replace(/\s+/g," ").trim();
  const text=clean.length>78?clean.slice(0,77).replace(/\s+\S*$/,"")+"…":clean;
  const [topic,...rest]=text.split(" · ");
  const heading=rest.length && topic.length<=38
    ? "{\\c&H42BCF5&\\fs"+Math.round(Math.min(w*.052,h*.068))+"}"+topic+"{\\r}\\N"+rest.join(" · ").replace(/^(.{4,18} HAY) (.{5,22})$/u,"$1\\N$2")
    : text;
  const size=Math.round(Math.min(w*.075,h*.095,1.65*w/Math.max(1,text.length)**.65));
  const margin=Math.round(w*.07);
  return "[Script Info]\nScriptType: v4.00+\nPlayResX: "+w+"\nPlayResY: "+h+
    "\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"+
    "Style: Default,Montserrat,"+size+",&H00FFFFFF,&H00000000,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,4,"+margin+","+margin+",0,1\n"+
    "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"+
    "Dialogue: 0,0:00:00.00,0:00:10.00,Default,,0,0,0,,{\\pos("+margin+","+Math.round(h*.82)+")}"+heading+"\n";
}

const pending=new Map<string,Promise<string>>();
export async function coverFor(p:Project,cache:string,check:(file:string)=>string,run:(args:string[])=>Promise<string>){
  const assets=new Map(p.assets.filter(a=>!a.error&&!a.placeholder).map(a=>[a.id,a]));
  const used=p.beats.flatMap(b=>{
    const a=assets.get(b.assetId);
    if(!a || b.missingFootage || b.placeholderFor)return [];
    return [{file:check(a.path),thumb:a.thumbnail,ms:a.kind==="image"?0:b.sourceInMs+Math.floor(b.durationMs*.45)}];
  });
  if(!used.length)throw new Error("Chưa có cảnh thật để tạo ảnh bìa.");
  const picks=[...new Set([0,Math.floor(used.length*.33),Math.floor(used.length*.67)])].map(i=>used[i]);
  const {title}=publication(p);
  const key=createHash("sha256").update(JSON.stringify([3,picks,title,p.ratio])).digest("hex");
  const file=path.join(cache,"cover-"+key+".jpg");
  if((await fs.stat(file).catch(()=>null))?.size)return file;
  const active=pending.get(key);
  if(active)return active;
  const job=(async()=>{
    const work=await fs.mkdtemp(path.join(cache,"cover-"));
    try{
      const w=p.ratio==="16:9"?1920:1080,h=p.ratio==="9:16"?1920:1080;
      let best="",score=-Infinity;
      for(const [i,pick] of picks.entries()){
        const tmp=path.join(work,i+".jpg");
        try{
          await run(["-v","error","-y",...(pick.ms?["-ss",String(pick.ms/1000)]:[]),"-i",pick.file,"-vf","scale="+w+":"+h+":force_original_aspect_ratio=increase,crop="+w+":"+h+",setsar=1","-frames:v","1","-q:v","2",tmp]);
          const value=contrast(tmp);
          if(value>score && (await fs.stat(tmp)).size){best=tmp;score=value;}
        }catch{continue;}
      }
      if(!best)throw new Error("Không đọc được hình từ các cảnh đã chọn.");
      const ass=path.join(work,"title.ass");
      await fs.writeFile(ass,coverTitle(title,w,h));
      const escaped=ass.replace(/\\/g,"/").replace(/:/g,"\\:").replace(/'/g,"\\'");
      const out=path.join(work,"cover.jpg");
      const filter="drawbox=x=0:y=ih*0.64:w=iw:h=ih*0.36+2:color=0x032254@0.94:t=fill,"+
        "drawbox=x=iw*0.07:y=ih*0.68:w=iw*0.10:h=8:color=0xF5BC42:t=fill,subtitles=filename='"+escaped+"'";
      await run(["-v","error","-y","-i",best,"-vf",filter,"-frames:v","1","-q:v","2",out]);
      await fs.rename(out,file);
      return file;
    }finally{await fs.rm(work,{recursive:true,force:true});}
  })().finally(()=>pending.delete(key));
  pending.set(key,job);
  return job;
}

export async function writePostFiles(p:Project,cover:string|undefined,folder:string,stem:string){
  const {title,description}=publication(p);
  const extension=cover&&path.extname(cover).toLowerCase()===".png"?".png":".jpg";
  for(let attempt=0;attempt<5;attempt++){
    const base=path.join(folder,attempt?stem+"-"+randomUUID().slice(0,8):stem);
    const caption=base+".txt";
    const image=cover?base+extension:"";
    const written:string[]=[];
    try{
      if(cover){
        await fs.copyFile(cover,image,constants.COPYFILE_EXCL);
        written.push(image);
      }
      const handle=await fs.open(caption,"wx");
      written.push(caption);
      try{await handle.writeFile(title+"\n\n"+description+"\n");}finally{await handle.close();}
      return {base,caption,image};
    }catch(error){
      for(const file of written)await fs.rm(file,{force:true});
      if((error as NodeJS.ErrnoException).code!=="EEXIST")throw error;
    }
  }
  throw new Error("Không tìm được tên file trống trong thư mục đã chọn.");
}

export async function writePost(p:Project,cover:string|undefined,folder:string,stem:string){
  return (await writePostFiles(p,cover,folder,stem)).image;
}
