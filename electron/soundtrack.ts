import fs from "node:fs/promises";
import path from "node:path";
import {soundPlan, type SoundClip} from "../shared/soundtrack";
import type {Project} from "../shared/types";

// Bundled PCM WAVs are stereo, signed 16-bit, 48 kHz with a 44-byte header.
const stride=192;
export let libraryDir="";
export function configureAudio(dir:string){libraryDir=dir;}
async function asset(name:string){
  if(/^[a-f0-9-]{36}\.wav$/.test(name))return fs.readFile(path.join(libraryDir,name));
  const root=path.resolve(__dirname,"../..");
  const data=await fs.readFile(path.join(root,"public/audio",name)).catch(()=>fs.readFile(path.join(root,"dist/audio",name)));
  if(data.toString("ascii",36,40)!=="data" || data.readUInt32LE(28)!==192000 || data.readUInt16LE(22)!==2)
    throw new Error("Sai định dạng âm thanh "+name);
  return data;
}
function samples(data:Buffer){
  return new Int16Array(data.buffer,data.byteOffset+44,(data.length-44)/2);
}

export async function writeSounds(p:Project,dir:string,mix:boolean,signal?:AbortSignal):Promise<SoundClip[]>{
  const clips=soundPlan(p);
  if(!clips.length)return [];
  const [music,...effects]=clips;
  const length=mix?Math.max(...clips.map(c=>c.start+c.duration)):music.duration;
  if(length>601000 || length<1)throw new Error("Thời lượng âm thanh không hợp lệ.");
  await fs.mkdir(dir,{recursive:true});
  const source=await asset(music.file);
  const buf=Buffer.alloc(44+length*stride);
  source.copy(buf,0,0,44);
  buf.writeUInt32LE(buf.length-8,4);
  buf.writeUInt32LE(buf.length-44,40);
  const out=samples(buf), song=samples(source);
  const speech=p.voicePath ? (p.captionCues?.length?p.captionCues:[{startMs:0,endMs:p.voiceDurationMs||music.duration}]) : [];
  const ranges=speech.slice().sort((a,b)=>a.startMs-b.startMs);
  let index=0, gain=speech.length ? .24:.58;
  for(let ms=0;ms<music.duration;ms++){
    if(ms%5000===0){
      await new Promise<void>(resolve=>setImmediate(resolve));
      signal?.throwIfAborted();
    }
    while(index<ranges.length && ranges[index].endMs+200<ms) index++;
    const talking=index<ranges.length && ranges[index].startMs-180<=ms;
    gain+=((talking ? .24:.58)-gain)/(talking?55:330);
    // CapCut applies the track gain on its timeline. Bake it only for mixed audio.
    const level=(mix ? music.gain : 1)*gain*Math.min(1,ms/130,(music.duration-ms)/850);
    const offset=ms*96, pos=offset%song.length;
    for(let j=0;j<96;j++) out[offset+j]=song[pos+j]*level;
  }
  const stored=new Map<string,string>();
  for(const c of effects){
    signal?.throwIfAborted();
    const key=c.file+"-"+c.duration+"-"+c.track;
    if(!mix && stored.has(key)){c.file=stored.get(key)!;continue;}
    let data=await asset(c.file);
    if(c.track!=="Logo HBG"){
      // Bake the soft attack, treble roll-off and release into both export formats.
      const frames=Math.min(c.duration*48,(data.length-44)/4);
      data=data.subarray(0,44+frames*4);
      data.writeUInt32LE(data.length-8,4);
      data.writeUInt32LE(data.length-44,40);
      const pcm=samples(data);
      for(let channel=0;channel<2;channel++){
        let low=0;
        for(let i=0;i<frames;i++){
          const k=i*2+channel;
          low+=.31*(pcm[k]-low);
          const envelope=Math.min(1,i/576,(frames-i-1)/2400);
          pcm[k]=low*envelope*envelope*(3-2*envelope);
        }
      }
    }
    if(!mix){
      const file=path.join(dir,"fx-"+c.duration+"-"+c.file);
      await fs.writeFile(file,data);
      stored.set(key,file);
      c.file=file;
    }else{
      const fx=samples(data);
      const size=Math.min(fx.length,c.duration*96);
      for(let j=0,k=c.start*96;j<size;j++,k++)
        out[k]=Math.max(-32768,Math.min(32767,out[k]+fx[j]*c.gain));
    }
  }
  music.file=path.join(dir,mix?"soundtrack.wav":music.file);
  await fs.writeFile(music.file,buf,{signal});
  return mix?[{...music,duration:length,gain:1}]:clips;
}
