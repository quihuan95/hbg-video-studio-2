import {promises as fs} from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import type {PathScan} from "../shared/footage-paths";

const media=/\.(mp4|mov|webm|jpg|jpeg|png)$/i;
export async function scanPaths(inputs:string[],signal:AbortSignal,notify:(name:string)=>void){
  const result:PathScan={id:randomUUID(),files:[],sources:[]};
  const files=new Set<string>(),folders=new Set<string>();
  for(const input of inputs){
    signal.throwIfAborted();
    notify(input);
    const row:PathScan["sources"][number]={input,count:0};
    result.sources.push(row);
    if(!/^[a-z]:\\[^\\]/i.test(input)||/[\0:*?"<>|]/.test(input.slice(2))||input.split("\\").some(s=>s===".."||s===".")){
      row.warning="Đường dẫn không hợp lệ.";continue;
    }
    const original=path.win32.normalize(input);
    const drive=original[0].toUpperCase();
    // The same letter may refer to different shares on different machines.
    // Resolve every path independently and never search by basename.
    const candidates=[original];
    if("XYZ".includes(drive)){
      for(const letter of "XYZ")if(letter!==drive)candidates.push(letter+original.slice(1));
    }
    let file=original;
    let info:import("node:fs").Stats|undefined;
    for(const candidate of candidates){
      signal.throwIfAborted();
      const entry=await fs.lstat(candidate).catch(()=>undefined);
      if(!entry)continue;
      if(entry.isSymbolicLink()){row.warning="Bỏ qua liên kết thư mục hoặc file.";continue;}
      file=candidate;
      info=entry;
      delete row.warning;
      break;
    }
    signal.throwIfAborted();
    if(!info){
      row.warning??=candidates.length>1?"Không tìm thấy hoặc không có quyền đọc trên X:, Y:, Z:.":"Không tìm thấy hoặc không có quyền đọc.";
      continue;
    }
    row.resolved=file;
    function add(f:string){
      const key=f.toLowerCase();
      if(files.has(key))return;
      if(files.size>=5000)throw new Error("Quá 5.000 file. Hãy chọn thư mục nhỏ hơn.");
      files.add(key);result.files.push(f);row.count++;
    }
    async function walk(folder:string){
      signal.throwIfAborted();
      if(folders.has(folder.toLowerCase()))return;
      folders.add(folder.toLowerCase());
      const entries=await fs.readdir(folder,{withFileTypes:true}).catch(()=>null);
      if(!entries){row.warning="Có thư mục không đọc được.";return;}
      for(const item of entries){
        signal.throwIfAborted();
        const f=path.join(folder,item.name);
        if(item.isDirectory())await walk(f);
        else if(item.isFile()&&media.test(item.name))add(f);
      }
    }
    if(info.isDirectory())await walk(file);
    else if(info.isFile()&&media.test(file))add(file);
    else row.warning="Định dạng không được hỗ trợ.";
    if(!row.count&&!row.warning)row.warning="Không có file mới hoặc đã trùng nguồn khác.";
  }
  return result;
}
