import {createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import {Readable} from "node:stream";
import path from "node:path";

/** Serve an already-authorized local file with accurate byte-range headers. */
export async function mediaResponse(file:string,request:Request):Promise<Response>{
  const info=await stat(file);
  if(!info.isFile())return new Response(null,{status:404});
  const mime:Record<string,string>={".mp4":"video/mp4",".mov":"video/quicktime",".webm":"video/webm",".mp3":"audio/mpeg",".wav":"audio/wav",".m4a":"audio/mp4",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp"};
  const headers=new Headers({"Content-Type":mime[path.extname(file).toLowerCase()]||"application/octet-stream","Accept-Ranges":"bytes"});
  let start=0,end=info.size-1,status=200;
  const range=request.headers.get("range");
  if(range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!match||(!match[1]&&!match[2]))return new Response(null,{status:416,headers:{"Content-Range":`bytes */${info.size}`}});
    if(match[1]){start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),end):end;}
    else start=Math.max(0,info.size-Number(match[2]));
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||start>=info.size)return new Response(null,{status:416,headers:{"Content-Range":`bytes */${info.size}`}});
    status=206;headers.set("Content-Range",`bytes ${start}-${end}/${info.size}`);
  }
  headers.set("Content-Length",String(Math.max(0,end-start+1)));
  if(request.method==="HEAD"||!info.size)return new Response(null,{status,headers});
  const stream=createReadStream(file,{start,end});
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>,{status,headers});
}
