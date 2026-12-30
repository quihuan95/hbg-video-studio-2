import path from "node:path";
import {Worker} from "node:worker_threads";
import {readFile,stat} from "node:fs/promises";
import type {BriefSource} from "../shared/types";

const limit=15*1024*1024;
const tooBig="Tài liệu vượt 15 MB. Hãy tách phần kịch bản cần dùng.";
const unsupported="Không đọc được nội dung. Hãy chọn Word, Excel, CSV hoặc TXT không khóa mật khẩu.";
export async function localBrief(file:string){
  if((await stat(file)).size>limit)throw new Error(tooBig);
  return {...await extractBrief(await readFile(file),path.extname(file).slice(1).toLowerCase()),name:path.basename(file)};
}
export function extractBrief(data:Buffer,kind:string):Promise<BriefSource>{
  if(data.length>limit)throw new Error(tooBig);
  if(!["doc","docx","xls","xlsx","txt","csv","auto"].includes(kind))throw new Error(unsupported);
  return new Promise((resolve,reject)=>{
    const worker=new Worker(path.join(__dirname,"brief-worker.js"),{
      workerData:{data,kind},resourceLimits:{maxOldGenerationSizeMb:192}
    });
    const timer=setTimeout(()=>{void worker.terminate();reject(new Error("Tài liệu quá phức tạp. Hãy tách nhỏ file."));},20000);
    worker.once("message",(result:BriefSource|null)=>{
      if(result?.pages.length && result.pages.every(p=>p.text.trim() && p.text.length<=2000000))resolve(result);
      else reject(new Error(unsupported));
      void worker.terminate();
    });
    worker.once("error",()=>reject(new Error(unsupported)));
    worker.once("exit",()=>{clearTimeout(timer);reject(new Error(unsupported));});
  });
}

export function parseGoogleLink(link:string){
  const invalid=new Error("Dùng link chia sẻ trực tiếp của Google Docs, Sheets hoặc Drive.");
  let u:URL;
  try{u=new URL(link.trim());}catch{throw invalid;}
  if(u.protocol!=="https:"||u.port||u.username||u.password)throw invalid;
  const doc=u.hostname==="docs.google.com" && u.pathname.match(/^\/(document|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]{10,})(?:\/|$)/);
  const drive=u.hostname==="drive.google.com";
  const folder=drive && u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})(?:\/|$)/);
  const file=drive && u.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([\w-]{10,})(?:\/|$)/);
  const id=doc?doc[2]:folder?folder[1]:file?file[1]:drive&&["/open","/uc"].includes(u.pathname)?u.searchParams.get("id"):null;
  if(!id||!/^[\w-]{10,200}$/.test(id))throw invalid;
  const gid=u.searchParams.get("gid")??new URLSearchParams(u.hash.slice(1)).get("gid");
  if(gid!==null&&!/^\d+$/.test(gid))throw new Error("Mã tab Google Sheets không hợp lệ.");
  const key=u.searchParams.get("resourcekey");
  return {id,kind:doc?doc[1]:folder?"folder":"file",gid:gid && /^\d+$/.test(gid)?gid:null,key:key&&/^[\w-]+$/.test(key)?key:null};
}

const needAccess="Không đọc được link. Kiểm tra quyền xem, kết nối Google hoặc tải file xuống rồi chọn từ máy.";
async function download(url:string,headers:Record<string,string>={},maxBytes=limit){
  const oversize=maxBytes===limit?tooBig:"Cấu hình vượt "+(maxBytes/1048576)+" MB.";
  const signal=AbortSignal.timeout(25000);
  for(let hop=0;hop<5;hop++){
    const response=await fetch(url,{redirect:"manual",signal,headers});
    if(response.status>=300 && response.status<400){
      const location=response.headers.get("location");
      await response.body?.cancel();
      if(!location)throw new Error(needAccess);
      const next=new URL(location,url);
      if(next.protocol!=="https:"||next.username||next.password||next.port||
        !(["docs.google.com","drive.google.com","drive.usercontent.google.com"].includes(next.hostname)||next.hostname.endsWith(".googleusercontent.com")))throw new Error(needAccess);
      url=next.href;headers={};continue;
    }
    if(!response.ok || !response.body || /text\/html/i.test(response.headers.get("content-type")||"")){
      await response.body?.cancel();throw new Error(needAccess);
    }
    if(Number(response.headers.get("content-length"))>maxBytes){await response.body.cancel();throw new Error(oversize);}
    const chunks:Buffer[]=[];
    let total=0;
    const reader=response.body.getReader();
    for(;;){
      const part=await reader.read();
      if(part.done)break;
      total+=part.value.length;
      if(total>maxBytes){await reader.cancel();throw new Error(oversize);}
      chunks.push(Buffer.from(part.value));
    }
    const data=Buffer.concat(chunks);
    if(/^\s*<(?:!doctype html|html)/i.test(data.toString("utf8",0,128)))throw new Error(needAccess);
    return data;
  }
  throw new Error(needAccess);
}
const docMime="application/vnd.google-apps.document";
const sheetMime="application/vnd.google-apps.spreadsheet";
const folderMime="application/vnd.google-apps.folder";
const base="https://www.googleapis.com/drive/v3/files";
export async function googleDocument(link:string,token?:string):Promise<BriefSource>{
  const {id,kind,gid,key}=parseGoogleLink(link);
  const resource=key?"&resourcekey="+key:"";
  if(!token){
    if(kind==="folder")throw new Error("Kết nối Google để liệt kê tài liệu trong thư mục Drive, hoặc dán link từng file.");
    if(kind==="document")return extractBrief(await download("https://docs.google.com/document/d/"+id+"/export?format=txt"+resource),"txt");
    if(kind==="spreadsheets"){
      const format=gid?"csv":"xlsx";
      return extractBrief(await download("https://docs.google.com/spreadsheets/d/"+id+"/export?format="+format+(gid?"&gid="+gid:"")+resource),format);
    }
    return extractBrief(await download("https://drive.usercontent.google.com/download?id="+id+"&export=download"+resource),"auto");
  }
  const headers:Record<string,string>={Authorization:"Bearer "+token};
  if(key)headers["X-Goog-Drive-Resource-Keys"]=id+"/"+key;
  const get=async(url:string)=>JSON.parse((await download(url,headers)).toString("utf8"));
  if(kind==="spreadsheets"&&gid!==null){
    const baseURL="https://sheets.googleapis.com/v4/spreadsheets/"+id;
    const meta=await get(baseURL+"?fields=properties(title),sheets(properties(sheetId,title,hidden))");
    const tab=meta.sheets?.find((s:{properties:{sheetId:number}})=>String(s.properties.sheetId)===gid)?.properties;
    if(!tab?.title||tab.hidden)throw new Error("Không tìm thấy tab Google Sheets đã chọn. Kiểm tra lại gid.");
    const range="'"+tab.title.replace(/'/g,"''")+"'";
    const data=await get(baseURL+"/values/"+encodeURIComponent(range)+"?valueRenderOption=FORMATTED_VALUE");
    const text=(data.values??[]).map((row:unknown[])=>row.map(value=>{
      const cell=String(value??"");
      return /[\t\r\n"]/.test(cell)?'"'+cell.replace(/"/g,'""')+'"':cell;
    }).join("\t")).join("\n");
    if(!text.trim())throw new Error("Tab Google Sheets đang trống.");
    return {name:meta.properties?.title,pages:[{name:tab.title,text}]};
  }
  const meta=await get(base+"/"+id+"?fields=mimeType,name&supportsAllDrives=true");
  if(meta.mimeType===folderMime){
    const files:NonNullable<BriefSource["files"]>=[];
    let pageToken="";
    do {
      const params=new URLSearchParams({q:"'"+id+"' in parents and trashed=false",fields:"nextPageToken,files(id,name,mimeType,resourceKey)",pageSize:"500",supportsAllDrives:"true",includeItemsFromAllDrives:"true"});
      if(pageToken)params.set("pageToken",pageToken);
      const result=await get(base+"?"+params);
      for(const f of result.files||[]){
        if(![docMime,sheetMime,folderMime].includes(f.mimeType)&&!/\.(docx?|xlsx?|csv|txt)$/i.test(f.name))continue;
        files.push({name:(f.mimeType===folderMime?"📁 ":"")+f.name,url:"https://drive.google.com/open?id="+f.id+(f.resourceKey?"&resourcekey="+f.resourceKey:"")});
      }
      pageToken=result.nextPageToken;
    }while(pageToken);
    if(!files.length)throw new Error("Thư mục không có tài liệu phù hợp.");
    return {files,pages:[]};
  }
  if([docMime,sheetMime].includes(meta.mimeType)){
    const doc=meta.mimeType===docMime;
    const mime=doc?"text/plain":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    const result=await extractBrief(await download(base+"/"+id+"/export?mimeType="+encodeURIComponent(mime),headers),doc?"txt":"xlsx");
    return {...result,name:meta.name};
  }
  const extension=path.extname(meta.name).slice(1).toLowerCase();
  if(!/^(docx?|xlsx?|csv|txt)$/.test(extension))throw new Error(unsupported);
  return {...await extractBrief(await download(base+"/"+id+"?alt=media&supportsAllDrives=true",headers),extension),name:meta.name};
}

export async function googleConfig(link:string,token?:string,maxBytes=1024*1024){
  const {kind,id,key}=parseGoogleLink(link);
  if(kind!=="document" && kind!=="file")throw new Error("Chọn Google Docs hoặc một file JSON trên Google Drive.");
  const resource=key?"&resourcekey="+key:"";
  const headers:Record<string,string>={};
  let url=kind==="document"?"https://docs.google.com/document/d/"+id+"/export?format=txt"+resource
    :"https://drive.usercontent.google.com/download?id="+id+"&export=download"+resource;
  if(token){
    headers.Authorization="Bearer "+token;
    if(key)headers["X-Goog-Drive-Resource-Keys"]=id+"/"+key;
    url=base+"/"+id+(kind==="document"?"/export?mimeType=text%2Fplain":"?alt=media&supportsAllDrives=true");
  }
  return (await download(url,headers,maxBytes)).toString("utf8");
}
