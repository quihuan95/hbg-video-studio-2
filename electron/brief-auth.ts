import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {readFile} from "node:fs/promises";
import {OAuth2Client} from "google-auth-library";
import {shell} from "electron";
import {googleDesktop,type GoogleDesktop} from "./app-config";

let session:OAuth2Client|undefined;
let connecting:AbortController|undefined;
export function cancelConnection(){
  if(!connecting)return false;
  connecting.abort();
  return true;
}
let desktop:GoogleDesktop|undefined;
let refreshToken:string|undefined;
let writable=false;
let appData=false;
export function credentials(){return desktop;}
export function refresh(){return refreshToken;}
export function canWrite(){return writable&&connected();}
export function canSync(){return appData&&connected();}
export function restore(config:GoogleDesktop|undefined,refresh?:string,write=false,sync=false){
  if(desktop?.client_id===config?.client_id&&desktop?.client_secret===config?.client_secret&&!refresh)return;
  desktop=config;
  refreshToken=refresh;
  writable=write;
  appData=sync;
  session=undefined;
  if(config&&refresh){
    session=new OAuth2Client(config.client_id,config.client_secret);
    session.setCredentials({refresh_token:refresh});
  }
}
export function connected(){return !!session;}
export function disconnect(){session=undefined;refreshToken=undefined;writable=false;appData=false;}
export async function accessToken(){
  if(!session)return;
  try{
    const {token}=await session.getAccessToken();
    if(token)return token;
  }catch{}
  disconnect();
  throw new Error("Đã hết phiên Google. Hãy kết nối lại.");
}
export async function connectGoogle(file?:string,write=false,sync=false){
  if(connecting)throw new Error("Đang chờ cấp quyền Google.");
  const attempt=new AbortController();
  connecting=attempt;
  const {signal}=attempt;
  const server=createServer();
  try{
    const config=file?await readFile(file,"utf8").then(s=>googleDesktop.parse(JSON.parse(s).installed)).catch(()=>undefined):desktop;
    if(signal.aborted)return false;
    if(!config?.client_id?.endsWith(".apps.googleusercontent.com")||!config.client_secret)
      throw new Error("Chọn file OAuth Client ID loại Desktop app từ Google Cloud.");
    await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
    const address=server.address();
    if(!address||typeof address==="string")throw new Error("Không thể mở cửa sổ kết nối.");
    const redirect="http://127.0.0.1:"+address.port;
    const client=new OAuth2Client(config.client_id,config.client_secret,redirect);
    const state=randomBytes(32).toString("hex");
    const {codeVerifier,codeChallenge}=await client.generateCodeVerifierAsync();
    if(signal.aborted)return false;
    const scopes=["https://www.googleapis.com/auth/drive.readonly"];
    if(sync)scopes.push("https://www.googleapis.com/auth/drive.appdata");
    if(write)scopes.push("https://www.googleapis.com/auth/drive.file");
    const url=client.generateAuthUrl({access_type:"offline",prompt:"consent",state,scope:scopes,code_challenge:codeChallenge,code_challenge_method:"S256" as import("google-auth-library").CodeChallengeMethod});
    const code=await new Promise<string|undefined>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("Hết thời gian đăng nhập Google. Bấm lại để mở trình duyệt.")),120000);
      const cancel=()=>{clearTimeout(timer);resolve(undefined);};
      signal.addEventListener("abort",cancel,{once:true});
      server.on("request",(req,res)=>{
        const u=new URL(redirect+(req.url||"/"));
        if(u.pathname!=="/"||u.searchParams.get("state")!==state||signal.aborted){res.writeHead(400);res.end();return;}
        const value=u.searchParams.get("code");
        clearTimeout(timer);
        res.writeHead(200,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","Connection":"close"});
        res.end(value?"Bạn có thể quay lại HBG Studio và đóng trang này.":"Đã hủy đăng nhập Google.");
        if(value)resolve(value);else reject(new Error("Bạn chưa cấp quyền Google Drive. Hãy thử lại."));
      });
      shell.openExternal(url).catch(()=>{clearTimeout(timer);reject(new Error("Không mở được trình duyệt."));});
    });
    if(!code||signal.aborted)return false;
    const result=await Promise.race([
      client.getToken({code,codeVerifier}).catch(()=>{throw new Error("Không xác nhận được kết nối Google. Kiểm tra OAuth Desktop và Drive API.");}),
      new Promise<undefined>(resolve=>signal.addEventListener("abort",()=>resolve(undefined),{once:true})),
    ]);
    if(!result||signal.aborted)return false;
    const {tokens}=result;
    client.setCredentials(tokens);
    desktop=config;
    refreshToken=tokens.refresh_token??undefined;
    writable=write;
    appData=sync;
    session=client;
    return true;
  }finally{
    server.close();
    if(signal.aborted)server.closeAllConnections();
    connecting=undefined;
  }
}
