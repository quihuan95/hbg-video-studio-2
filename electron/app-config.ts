import {createCipheriv,createDecipheriv,randomBytes,scrypt} from "node:crypto";
import {z} from "zod";
import {catalogSchema} from "../shared/scene-library";
import {defaultReuse,type Settings} from "../shared/types";
import {projectSchema,settingsSchema} from "./validation";
import {importConfig,mergeSettings,readCloudSettings} from "./config";
import {parseGoogleLink} from "./brief-reader";

const filePath=z.string().max(32768);
export const preferences=projectSchema.pick({
  ratio:true,exportMode:true,backgroundFill:true,transition:true,beatSync:true,
  soundEnabled:true,musicEnabled:true,musicVolume:true,keywordOpacity:true,keywordSoundEnabled:true,
  useFootagePlaceholders:true,allowIllustrativeFootage:true,avoidRepeatedShots:true,
  requireMatchingFootage:true,allowStockFallback:true,projectSourcesOnly:true,independentCaptions:true,
  logo:true,outro:true,brandApplied:true,keywordSoundPath:true,musicPath:true,
});
const client=z.object({clientKey:z.string().min(1).max(500),clientSecret:z.string().min(1).max(1000)}).strict();
const channels=z.object({
  youtube:client.refine(c=>c.clientKey.endsWith(".apps.googleusercontent.com")).optional(),
  tiktok:client.optional(),
}).strict();
export const googleDesktop=z.object({
  client_id:z.string().max(500).endsWith(".apps.googleusercontent.com"),
  client_secret:z.string().min(1).max(1000),
});
export type GoogleDesktop=z.infer<typeof googleDesktop>;
const secrets=z.object({
  keys:settingsSchema.pick({openaiKey:true,elevenKey:true,geminiKey:true}).strict(),
  channels,
  google:googleDesktop.optional(),
}).strict();
const encoded=z.string().regex(/^[a-f0-9]+$/);
const envelope=z.object({
  salt:encoded.length(32),iv:encoded.length(24),tag:encoded.length(32),data:encoded.max(8*1024*1024)
}).strict();
const backup=z.object({
  app:z.literal("hbg-shorts-studio"),version:z.literal(2),
  settings:settingsSchema.omit({openaiKey:true,elevenKey:true,geminiKey:true}).strict(),
  preferences:preferences.strict(),
  cloudSource:z.string().max(4096).refine(value=>{
    if(!value)return true;
    try{return ["document","file"].includes(parseGoogleLink(value).kind);}catch{return false;}
  }),
  catalog:catalogSchema.refine(c=>c.rows.every(r=>!r.footage)),
  rules:z.string().max(1500),
  folders:z.object({capcut:filePath,updates:filePath,video:filePath}).strict(),
  encrypted:envelope.optional(),
}).strict();
type Backup=z.infer<typeof backup>;
type Secrets=z.infer<typeof secrets>;
const derive=(password:string,salt:Buffer)=>new Promise<Buffer>((resolve,reject)=>{
  scrypt(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key));
});
async function seal(value:unknown,password:string){
  if(password.length<8)throw new Error("Mật khẩu cần ít nhất 8 ký tự.");
  const salt=randomBytes(16),iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",await derive(password,salt),iv);
  const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
  return {salt:salt.toString("hex"),iv:iv.toString("hex"),tag:cipher.getAuthTag().toString("hex"),data:data.toString("hex")};
}
async function unseal(value:z.infer<typeof envelope>,password:string){
  if(!password)throw new Error("File có khóa mã hóa. Nhập mật khẩu ở mục Khóa API rồi chọn lại file.");
  try{
    const key=await derive(password,Buffer.from(value.salt,"hex"));
    const cipher=createDecipheriv("aes-256-gcm",key,Buffer.from(value.iv,"hex"));
    cipher.setAuthTag(Buffer.from(value.tag,"hex"));
    const bytes=Buffer.concat([cipher.update(Buffer.from(value.data,"hex")),cipher.final()]);
    return JSON.parse(bytes.toString("utf8"));
  }catch{throw new Error("Sai mật khẩu hoặc phần khóa trong file bị hỏng.");}
}
export async function exportAppConfig(settings:Settings,options:Omit<Backup,"app"|"version"|"settings"|"encrypted">,clients:Secrets["channels"],password:string,google?:GoogleDesktop){
  const {openaiKey,elevenKey,geminiKey,...plain}=settingsSchema.parse(settings);
  const encrypted=password?await seal(secrets.parse({keys:{openaiKey,elevenKey,geminiKey},channels:clients,google}),password):undefined;
  const result=backup.safeParse({app:"hbg-shorts-studio",version:2,settings:{reuse:defaultReuse,...plain},...options,encrypted});
  if(!result.success)throw new Error("Không thể xuất cấu hình. Kiểm tra link đồng bộ và các thiết lập hiện tại.");
  return result.data;
}
export async function importAppConfig(text:string,current:Settings,password:string):Promise<{settings:Settings;options?:Omit<Backup,"encrypted">;clients?:Secrets["channels"];google?:GoogleDesktop}>{
  let raw;
  try{raw=JSON.parse(text.replace(/^\uFEFF/,""));}catch{raw=undefined;}
  if(raw?.version!==2){
    try{return {settings:importConfig(text,current)};}catch{return {settings:readCloudSettings(text,current)};}
  }
  const parsed=backup.safeParse(raw);
  if(!parsed.success)throw new Error("File cấu hình HBG không hợp lệ. Kiểm tra lại file đã xuất.");
  const {encrypted,...options}=parsed.data;
  const privateData=encrypted?secrets.parse(await unseal(encrypted,password)):undefined;
  const settings=mergeSettings(current,settingsSchema.parse({...options.settings,openaiKey:"",elevenKey:"",...privateData?.keys}));
  return {settings,options,clients:privateData?.channels,google:privateData?.google};
}

const driveEnvelope=z.object({app:z.literal("hbg-drive-config"),version:z.literal(1),encrypted:envelope}).strict();
const driveData=z.object({backup:backup.omit({encrypted:true}),private:secrets}).strict();

export async function exportDriveConfig(config:Backup,settings:Settings,clients:Secrets["channels"],google:GoogleDesktop,key:string){
  const {openaiKey,elevenKey,geminiKey}=settings;
  const {encrypted,...publicConfig}=config;
  if(encrypted)throw new Error("Cấu hình Drive đã được mã hóa.");
  const data=driveData.parse({backup:publicConfig,private:{keys:{openaiKey,elevenKey,geminiKey},channels:clients,google}});
  const text=JSON.stringify({app:"hbg-drive-config",version:1,encrypted:await seal(data,key)});
  if(Buffer.byteLength(text)>4*1024*1024)throw new Error("Cấu hình Drive vượt quá 4 MB.");
  return text;
}

export async function importDriveConfig(text:string,current:Settings,key:string){
  let raw:unknown;
  try{raw=JSON.parse(text);}catch{throw new Error("Không đọc được file cấu hình Drive.");}
  const file=driveEnvelope.safeParse(raw);
  if(!file.success)throw new Error("Chọn file cấu hình Drive đã mã hóa của HBG Studio.");
  const decrypted=await unseal(file.data.encrypted,key).catch(()=>{
    throw new Error("Không mở được cấu hình Drive. Kiểm tra tài khoản Google hoặc file cấu hình.");
  });
  const decoded=driveData.safeParse(decrypted);
  if(!decoded.success)throw new Error("Nội dung cấu hình Drive không hợp lệ.");
  const data=decoded.data;
  const settings=mergeSettings(current,settingsSchema.parse({...data.backup.settings,...data.private.keys}));
  return {settings,options:data.backup,clients:data.private.channels,google:data.private.google};
}
