import {safeStorage,shell} from "electron";
import {createServer} from "node:http";
import {randomBytes,createHash} from "node:crypto";
import {readFile,writeFile,rename,mkdir} from "node:fs/promises";
import path from "node:path";
import type {Platform,PublishAccount} from "../shared/publishing";

export class ProviderError extends Error {constructor(message:string,public status:number,public reason:string){super(message);}}
export async function responseJson(response:Response,stage="API"){
  const data=await response.json().catch(()=>({}));
  if(!response.ok || (data.error && data.error.code!=="ok")){
    const reason=typeof data.error==="string"?data.error:data.error?.errors?.[0]?.reason||data.error?.code||response.status;
    const code=String(reason).replace(/[^a-zA-Z0-9_ .-]/g,"").slice(0,100);
    const detail=String(data.error_description||data.error?.message||"").toLowerCase();
    // Map provider diagnostics to fixed text: never expose returned codes, tokens or credentials.
    const hint=/code_verifier|code.challenge|pkce/.test(detail)?"TikTok không chấp nhận xác minh PKCE của phiên đăng nhập."
      :/redirect.?uri/.test(detail)?"Đường dẫn callback không khớp với phiên cấp quyền."
      :/client.?secret/.test(detail)?"Kiểm tra Client secret của đúng môi trường Sandbox/Production."
      :/client.?key|client.?id/.test(detail)?"Kiểm tra Client key của đúng môi trường Sandbox/Production."
      :/content.type|form.urlencoded|request body/.test(detail)?"Nhà cung cấp không chấp nhận định dạng yêu cầu."
      :/code/.test(detail)?"Mã cấp quyền không hợp lệ, đã dùng hoặc hết hạn. Hãy kết nối lại."
      :"Kiểm tra quyền API, hạn mức và kết nối tài khoản.";
    throw new ProviderError(`${stage} HTTP ${response.status}: ${code}. ${hint}`,response.status,code);
  }
  return data;
}
export function request(url:string,init:RequestInit={}){
  // YouTube uses 308 as an upload progress response. Never follow redirects.
  const upload=init.method==="PUT"&&new URL(url).hostname.endsWith(".googleapis.com");
  return fetch(url,{...init,redirect:upload?"manual":"error",signal:AbortSignal.timeout(120000)}).catch((error)=>{
    const code=error?.cause?.code;
    const detail=error?.name==="TimeoutError"?"Hết thời gian chờ":typeof code==="string"&&/^(?:E[A-Z0-9_]+|UND_ERR_[A-Z_]+)$/.test(code)?code:"";
    throw new Error("Không nhận được phản hồi API"+(detail?" ("+detail+")":"")+". Kiểm tra trạng thái trước khi gửi lại.");
  });
}
type Config={clientKey:string;clientSecret:string};
interface Account extends PublishAccount {access:string;refresh:string;expires:number;config:Config}
interface Vault {configs:Partial<Record<Platform,Config>>;accounts:Account[]}
export class PublishingAuth {
  private data:Vault={configs:{},accounts:[]};
  private busy=false;
  private writes=Promise.resolve();
  private tokens=new Map<string,Promise<string>>();
  constructor(private dir:string){}
  async load(){
    try {this.data=JSON.parse(safeStorage.decryptString(await readFile(path.join(this.dir,"accounts.bin"))));}
    catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw new Error("Không mở được kho kết nối đăng video. Không ghi đè thông tin hiện có.");}
  }
  private save(){
    if(!safeStorage.isEncryptionAvailable())throw new Error("Windows chưa cung cấp kho mã hóa tài khoản.");
    const bytes=safeStorage.encryptString(JSON.stringify(this.data));
    const work=this.writes.catch(()=>{}).then(async()=>{await mkdir(this.dir,{recursive:true});const file=path.join(this.dir,"accounts.bin");await writeFile(file+".tmp",bytes);await rename(file+".tmp",file);});
    this.writes=work;return work;
  }
  publicState(){return {accounts:this.data.accounts.map(({id,platform,name})=>({id,platform,name})),configured:{youtube:!!this.data.configs.youtube,tiktok:!!this.data.configs.tiktok}};}
  clientSettings(){return {...this.data.configs};}
  async restoreClients(configs:Vault["configs"]){
    if(this.busy||this.tokens.size)throw new Error("Đợi kết nối kênh hoàn tất.");
    const previous=this.data.configs;
    this.data.configs=configs;
    try{await this.save();}catch(e){this.data.configs=previous;throw e;}
  }
  account(id:string){const a=this.data.accounts.find(a=>a.id===id);if(!a)throw new Error("Kết nối lại kênh trước khi đăng.");return a;}
  async configure(platform:Platform,config:Config){
    if(this.busy)throw new Error("Đang kết nối tài khoản.");
    this.data.configs[platform]=config;await this.save();
  }
  async disconnect(id:string){
    const a=this.account(id),token=await this.token(id);
    const url=a.platform==="youtube"?"https://oauth2.googleapis.com/revoke":"https://open.tiktokapis.com/v2/oauth/revoke/";
    const body=a.platform==="youtube"?new URLSearchParams({token:a.refresh||token}):new URLSearchParams({client_key:a.config.clientKey,client_secret:a.config.clientSecret,token});
    const response=await request(url,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
    if(!response.ok)throw new Error("Chưa thu hồi được quyền trên nền tảng. Thử lại hoặc thu hồi trong cài đặt tài khoản.");
    if(a.platform==="tiktok")await responseJson(response);
    this.data.accounts=this.data.accounts.filter(item=>item.id!==id);await this.save();
  }
  async token(id:string):Promise<string>{
    const a=this.account(id);
    if(a.expires>Date.now()+60000)return a.access;
    const existing=this.tokens.get(id);if(existing)return existing;
    const job=(async()=>{
      const fields:Record<string,string>={client_secret:a.config.clientSecret,refresh_token:a.refresh,grant_type:"refresh_token"};
      fields[a.platform==="youtube"?"client_id":"client_key"]=a.config.clientKey;
      const result=await responseJson(await request(a.platform==="youtube"?"https://oauth2.googleapis.com/token":"https://open.tiktokapis.com/v2/oauth/token/",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),"Gia hạn phiên");
      if(!result.access_token)throw new Error("Phiên hết hạn. Kết nối lại tài khoản.");
      a.access=result.access_token;a.refresh=result.refresh_token||a.refresh;a.expires=Date.now()+Number(result.expires_in)*1000;await this.save();return a.access;
    })().finally(()=>this.tokens.delete(id));this.tokens.set(id,job);return job;
  }
  async connect(platform:Platform){
    if(this.busy)throw new Error("Đang chờ cấp quyền trong trình duyệt.");
    if(!safeStorage.isEncryptionAvailable())throw new Error("Windows chưa cung cấp kho mã hóa tài khoản.");
    const config=this.data.configs[platform];if(!config)throw new Error("Cấu hình ứng dụng API trước khi kết nối.");
    this.busy=true;const server=createServer();let timer:NodeJS.Timeout|undefined;
    try{
      await new Promise<void>((ok,no)=>{server.once("error",no);server.listen(platform==="tiktok"?43827:0,"127.0.0.1",ok);});
      const addr=server.address();if(!addr||typeof addr==="string")throw new Error("Không mở được cổng đăng nhập.");
      const redirect=`http://127.0.0.1:${addr.port}/callback/`;
      const state=randomBytes(24).toString("hex"),verifier=randomBytes(48).toString("base64url");
      const challenge=createHash("sha256").update(verifier).digest(platform==="tiktok"?"hex":"base64url");
      const auth=new URL(platform==="youtube"?"https://accounts.google.com/o/oauth2/v2/auth":"https://www.tiktok.com/v2/auth/authorize/");
      const scopes=platform==="youtube"?["https://www.googleapis.com/auth/youtube.upload","https://www.googleapis.com/auth/youtube.readonly"]:["user.info.basic","video.publish"];
      const params:Record<string,string>={redirect_uri:redirect,response_type:"code",state,code_challenge:challenge,code_challenge_method:"S256",scope:scopes.join(platform==="youtube"?" ":",")};
      if(platform==="youtube")Object.assign(params,{client_id:config.clientKey,access_type:"offline",prompt:"consent select_account"});else params.client_key=config.clientKey;
      auth.search=new URLSearchParams(params).toString();
      const code=await new Promise<string>((ok,no)=>{
        timer=setTimeout(()=>no(new Error("Hết thời gian đăng nhập. Hãy kết nối lại.")),180000);
        server.on("request",(req,res)=>{
          const url=new URL(req.url||"/",redirect);
          if(url.pathname!=="/callback/"||url.searchParams.get("state")!==state){res.writeHead(400);res.end();return;}
          res.writeHead(200,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"});res.end("Quay lại HBG Studio để tiếp tục.");
          clearTimeout(timer);const code=url.searchParams.get("code");if(code)ok(code);else no(new Error("Bạn chưa cấp quyền đăng video."));
        });
        shell.openExternal(auth.toString()).catch(()=>no(new Error("Không mở được trình duyệt.")));
      });
      const fields:Record<string,string>={client_secret:config.clientSecret,code,code_verifier:verifier,redirect_uri:redirect,grant_type:"authorization_code"};fields[platform==="youtube"?"client_id":"client_key"]=config.clientKey;
      const tokens=await responseJson(await request(platform==="youtube"?"https://oauth2.googleapis.com/token":"https://open.tiktokapis.com/v2/oauth/token/",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),"Đổi mã cấp quyền");
      if(!tokens.access_token||!tokens.refresh_token)throw new Error("Chưa cấp đủ quyền duy trì kết nối. Thu hồi rồi kết nối lại.");
      const granted=String(tokens.scope||"").split(/[ ,]+/);if(scopes.some(scope=>!granted.includes(scope)))throw new Error("Cần cấp cả quyền đọc tài khoản và đăng video.");
      const headers={Authorization:`Bearer ${tokens.access_token}`};let remoteId:string,name:string;
      if(platform==="youtube"){
        const data=await responseJson(await request("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",{headers}));
        if(data.items?.length!==1)throw new Error("Hãy chọn đúng một kênh YouTube khi cấp quyền.");
        remoteId=data.items[0].id;name=data.items[0].snippet.title;
      }else{
        const data=await responseJson(await request("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name",{headers:{...headers,"Content-Type":"application/json"}}),"Đọc hồ sơ TikTok");
        remoteId=data.data?.user?.open_id;name=data.data?.user?.display_name;
      }
      if(!remoteId||!name)throw new Error("Không đọc được thông tin kênh.");
      const account:Account={id:platform+":"+remoteId,platform,name,config:{...config},access:tokens.access_token,refresh:tokens.refresh_token,expires:Date.now()+Number(tokens.expires_in)*1000};
      this.data.accounts=this.data.accounts.filter(a=>a.id!==account.id);this.data.accounts.push(account);await this.save();
    }finally{clearTimeout(timer);server.close();this.busy=false;}
  }
}
