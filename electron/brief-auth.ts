import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {readFile} from "node:fs/promises";
import {OAuth2Client} from "google-auth-library";
import {shell} from "electron";

let session:OAuth2Client|undefined;
let connecting=false;
export function connected(){return !!session;}
export function disconnect(){session=undefined;}
export async function accessToken(){
  if(!session)return;
  try{
    const {token}=await session.getAccessToken();
    if(token)return token;
  }catch{}
  session=undefined;
  throw new Error("Đã hết phiên Google. Hãy kết nối lại.");
}
export async function connectGoogle(file:string){
  if(connecting)throw new Error("Đang chờ cấp quyền Google.");
  const config=await readFile(file,"utf8").then(s=>JSON.parse(s).installed).catch(()=>undefined);
  if(!config?.client_id?.endsWith(".apps.googleusercontent.com")||!config.client_secret)
    throw new Error("Chọn file OAuth Client ID loại Desktop app từ Google Cloud.");
  connecting=true;
  const server=createServer();
  try{
    await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
    const address=server.address();
    if(!address||typeof address==="string")throw new Error("Không thể mở cửa sổ kết nối.");
    const redirect="http://127.0.0.1:"+address.port;
    const client=new OAuth2Client(config.client_id,config.client_secret,redirect);
    const state=randomBytes(32).toString("hex");
    const {codeVerifier,codeChallenge}=await client.generateCodeVerifierAsync();
    const url=client.generateAuthUrl({access_type:"online",state,scope:["https://www.googleapis.com/auth/drive.readonly"],code_challenge:codeChallenge,code_challenge_method:"S256" as import("google-auth-library").CodeChallengeMethod});
    const code=await new Promise<string>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("Hết thời gian kết nối Google.")),120000);
      server.on("request",(req,res)=>{
        const u=new URL(redirect+(req.url||"/"));
        if(u.pathname!=="/"||u.searchParams.get("state")!==state){res.writeHead(400);res.end();return;}
        const value=u.searchParams.get("code");
        clearTimeout(timer);
        res.writeHead(200,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"});
        res.end("Bạn có thể quay lại HBG Studio và đóng trang này.");
        if(value)resolve(value);else reject(new Error("Chưa cấp quyền đọc Google Drive."));
      });
      shell.openExternal(url).catch(()=>{clearTimeout(timer);reject(new Error("Không mở được trình duyệt."));});
    });
    const {tokens}=await client.getToken({code,codeVerifier}).catch(()=>{throw new Error("Không xác nhận được kết nối Google. Kiểm tra OAuth Desktop và Drive API.");});
    client.setCredentials(tokens);
    session=client;
  }finally{server.close();connecting=false;}
}
