import {createHash,randomUUID,randomBytes} from "node:crypto";
import {z} from "zod";
import {googleConfig} from "./brief-reader";

export const folderId="1tR8gbWRySEFDstKx7TX-dqq0ie3vNLmd";
export const fileName="HBG-Studio.config.enc.json";
const base="https://www.googleapis.com/drive/v3/files";
const fields="id,version,parents,name,trashed";
const file=z.object({
  id:z.string().regex(/^[\w-]{10,200}$/),version:z.string().regex(/^\d+$/),
  parents:z.array(z.string()),name:z.literal(fileName),trashed:z.literal(false),
}).refine(f=>f.parents.includes(folderId));
type File=z.infer<typeof file>;
export const linkFor=(id:string)=>"https://drive.google.com/file/d/"+id+"/view";
export const digest=(text:string)=>createHash("sha256").update(text).digest("hex");
async function request(url:string,token:string,init:RequestInit={}){
  const response=await fetch(url,{...init,headers:{Authorization:"Bearer "+token,...init.headers},
    redirect:"error",signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error("Drive báo lỗi "+response.status+". Kiểm tra quyền truy cập thư mục và kết nối Google.");
  return response.json();
}

export async function findConfig(token:string,id?:string):Promise<File|undefined>{
  if(id)return file.parse(await request(base+"/"+id+"?fields="+fields,token));
  const params=new URLSearchParams({
    q:"'"+folderId+"' in parents and trashed = false and name = '"+fileName+"'",
    fields:"nextPageToken,files("+fields+")",pageSize:"2",
  });
  const result=await request(base+"?"+params,token);
  if(result.nextPageToken||result.files.length>1)throw new Error("Có nhiều file cấu hình cùng tên trong thư mục Drive. Hãy kiểm tra lại trên máy chính.");
  return result.files.length?file.parse(result.files[0]):undefined;
}

export async function readConfig(id:string,token:string){
  return googleConfig(linkFor(id),token,4*1024*1024);
}

async function upload(token:string,text:string,metadata:{name:string;parents:string[];mimeType:string},current?:File){
  const url="https://www.googleapis.com/upload/drive/v3/files";
  const boundary=randomUUID();
  const body=current?text:[
    "--"+boundary,"Content-Type: application/json; charset=UTF-8","",JSON.stringify(metadata),
    "--"+boundary,"Content-Type: application/json","",text,"--"+boundary+"--","",
  ].join("\r\n");
  const target=current?url+"/"+current.id+"?uploadType=media":url+"?uploadType=multipart";
  const contentType=current?"application/json":"multipart/related; boundary="+boundary;
  return request(target+"&fields="+fields,token,{
    method:current?"PATCH":"POST",headers:{"Content-Type":contentType},body,
  });
}

export async function uploadConfig(token:string,text:string,current?:File){
  const metadata={name:fileName,parents:[folderId],mimeType:"application/json"};
  return file.parse(await upload(token,text,metadata,current));
}

const keyName="HBG-Studio."+folderId+".key";
const keyFile=z.object({id:z.string().regex(/^[\w-]{10,200}$/),name:z.literal(keyName),spaces:z.array(z.string()).optional()});
export async function configKey(token:string,create:boolean){
  const params=new URLSearchParams({
    spaces:"appDataFolder",q:"trashed = false and name = '"+keyName+"'",
    fields:"nextPageToken,files(id,name,spaces)",pageSize:"2",
  });
  const page=await request(base+"?"+params,token);
  if(page.nextPageToken||page.files.length>1)throw new Error("Có nhiều khóa cấu hình trong tài khoản Google. Kiểm tra lại máy chính.");
  if(!page.files.length){
    if(!create)throw new Error("Chưa có khóa cấu hình. Đăng nhập bằng cùng tài khoản Google của máy chính.");
    const key=randomBytes(32).toString("hex");
    const metadata={name:keyName,parents:["appDataFolder"],mimeType:"application/json"};
    keyFile.parse(await upload(token,JSON.stringify({key}),metadata));
    return key;
  }
  const item=keyFile.parse(page.files[0]);
  const data=await request(base+"/"+item.id+"?alt=media",token);
  const result=z.object({key:z.string().regex(/^[a-f0-9]{64}$/)}).strict().safeParse(data);
  if(!result.success)throw new Error("Khóa cấu hình Google Drive không hợp lệ.");
  return result.data.key;
}
