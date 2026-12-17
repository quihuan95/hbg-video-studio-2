import fs from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {audioItem} from "./validation";
import {libraryDir} from "./soundtrack";
import type {AudioItem} from "../shared/mix";

// Estimate the dominant pulse from 10 ms energy rises, then locate its phase.
export function detectPulse(samples:Int16Array){
  const hits:number[]=[];
  let previous=0;
  for(let i=0;i+960<=Math.min(samples.length,960*9000);i+=960){
    let energy=0;
    for(let j=i;j<i+960;j+=4)energy+=Math.abs(samples[j]);
    hits.push(Math.max(0,energy-previous));
    previous=energy;
  }
  if(hits.length<300)return {};
  let best=0,bpm=0;
  for(let n=65;n<=175;n++){
    let sum=0;
    for(let k=1;k<=4;k++){
      const lag=Math.round(6000*k/n);
      for(let i=lag;i<hits.length;i++)sum+=hits[i]*hits[i-lag]/k;
    }
    if(sum>best){best=sum;bpm=n;}
  }
  if(!bpm)return {};
  const period=6000/bpm;
  let phase=0,peak=0;
  for(let i=0;i<period;i++){
    let sum=0;
    for(let j=i;j<hits.length;j+=period)sum+=hits[Math.floor(j)];
    if(sum>peak){phase=i*10;peak=sum;}
  }
  return {bpm,phase};
}

export async function importAudio(file:string,kind:AudioItem["kind"],run:(args:string[])=>Promise<string>){
  const id=randomUUID();
  const temp=path.join(libraryDir,id+".pcm");
  try{
    await run(["-nostdin","-i",file,"-vn","-t",kind==="music"?"600":"10","-ac","2","-ar","48000","-f","s16le",temp]);
    const data=await fs.readFile(temp);
    const duration=Math.floor(data.length/192);
    if(duration<50)throw new Error("File âm thanh quá ngắn.");
    const samples=new Int16Array(data.buffer,data.byteOffset,duration*96);
    let max=0;
    for(const v of samples)max=Math.max(max,Math.abs(v));
    if(!max)throw new Error("File không có tiếng.");
    const gain=Math.min(4,18000/max);
    for(let i=0;i<samples.length;i++)samples[i]*=gain;
    const header=Buffer.from("524946460000000057415645666d7420100000000100020080bb000000ee0200040010006461746100000000","hex");
    header.writeUInt32LE(duration*192+36,4);
    header.writeUInt32LE(duration*192,40);
    const item=audioItem.parse({name:path.basename(file),file:id+".wav",kind,duration,...(kind==="music"?detectPulse(samples):{})});
    await fs.writeFile(path.join(libraryDir,item.file),Buffer.concat([header,data.subarray(0,duration*192)]));
    await fs.writeFile(path.join(libraryDir,id+".json"),JSON.stringify(item));
    return item;
  }finally{await fs.rm(temp,{force:true});}
}
export async function listAudio(){
  const items:AudioItem[]=[];
  for(const name of await fs.readdir(libraryDir)){
    if(!name.endsWith(".json"))continue;
    try{
      const item=audioItem.parse(JSON.parse(await fs.readFile(path.join(libraryDir,name),"utf8")));
      if(item.file!==name.replace(/\.json$/,".wav"))continue;
      await fs.access(path.join(libraryDir,item.file));
      items.push(item);
    }catch{continue;}
  }
  return items;
}
