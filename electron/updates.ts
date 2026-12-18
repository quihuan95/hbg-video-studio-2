import {createHash,randomUUID,verify} from "node:crypto";
import {createReadStream,createWriteStream,promises as fs} from "node:fs";
import path from "node:path";
import {pipeline} from "node:stream/promises";
import {z} from "zod";
import {key} from "../shared/release-key.json";

const artifact=z.object({size:z.number().int().positive().max(2**31),sha256:z.string().regex(/^[a-f0-9]{64}$/)});
const release=z.object({version:z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/),Setup:artifact,Portable:artifact});
export function newer(candidate:string,current:string){
  const a=candidate.split(".").map(Number),b=current.split(".").map(Number);
  return a[0]>b[0] || (a[0]===b[0] && (a[1]>b[1] || (a[1]===b[1] && a[2]>b[2])));
}
export function validateRelease(text:string,publicKey=key){
  try{
    const {payload,signature}=JSON.parse(text);
    if(typeof payload==="string" && verify(null,Buffer.from(payload),publicKey,Buffer.from(signature,"base64")))
      return release.parse(JSON.parse(payload));
  }catch{}
  throw Error("Thông tin bản cập nhật không hợp lệ hoặc sai chữ ký.");
}
const releases="https://github.com/quihuan95/hbg-video-studio-2/releases";
async function githubAsset(route:string,timeout:number){
  const response=await fetch(releases+route,{signal:AbortSignal.timeout(timeout),cache:"no-store"});
  if(!response.ok||!response.body){
    await response.body?.cancel();
    throw Error("Không tải được bản phát hành từ GitHub ("+response.status+").");
  }
  return response.body;
}
export async function lookup(folder:string){
  if(!folder){
    const stream=await githubAsset("/latest/download/hbg-update.json",15000);
    const chunks:Uint8Array[]=[];
    let size=0;
    for await(const chunk of stream){
      size+=chunk.length;
      if(size>16384)throw Error("Thông tin cập nhật quá lớn.");
      chunks.push(chunk);
    }
    return validateRelease(Buffer.concat(chunks).toString("utf8"));
  }
  const file=path.join(folder,"hbg-update.json");
  const stat=await fs.stat(file).catch(()=>null);
  if(!stat?.isFile()||stat.size>16384)throw Error("Không đọc được hbg-update.json. Kiểm tra thư mục cập nhật và kết nối NAS.");
  return validateRelease(await fs.readFile(file,"utf8"));
}
export async function stage(folder:string,cache:string,info:z.infer<typeof release>,kind:"Setup"|"Portable"){
  const filename="HBG-Studio-"+kind+"-"+info.version+".exe";
  const expected=info[kind];
  const source=path.join(folder,filename);
  if(folder){
  const stat=await fs.stat(source).catch(()=>null);
  if(!stat?.isFile() || stat.size!==expected.size)throw Error("Thiếu file "+filename+" hoặc file chưa được chép xong.");
  }
  await fs.mkdir(cache,{recursive:true});
  const target=path.join(cache,filename),tmp=target+"."+randomUUID()+".part";
  try{
    const hash=createHash("sha256");
    let size=0;
    const input=folder?createReadStream(source):await githubAsset("/download/v"+info.version+"/"+filename,30*60*1000);
    await pipeline(input,async function*(chunks){
      for await(const chunk of chunks){
        size+=chunk.length;
        if(size>expected.size)throw Error("File cập nhật thay đổi trong khi tải.");
        hash.update(chunk);
        yield chunk;
      }
    },createWriteStream(tmp,{flags:"wx"}));
    if(size!==expected.size||hash.digest("hex")!==expected.sha256)throw Error("File cập nhật sai mã kiểm tra. Đã hủy cài đặt.");
    await fs.rename(tmp,target);
    return target;
  }finally{await fs.rm(tmp,{force:true}).catch(()=>{});}
}
