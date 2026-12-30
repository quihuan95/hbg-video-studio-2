import {safeStorage,dialog,nativeImage} from "electron";
import {promises as fs,createReadStream} from "node:fs";
import {createHash,randomUUID} from "node:crypto";
import path from "node:path";
import {z} from "zod";
import type {Project} from "../shared/types";
import {publication,postFileName} from "../shared/publication";
import {writePostFiles} from "./publication";
import {platformSchema,postEditSchema,sendSchema,tiktokChunks,validateSend,type PublishPost,type PublishAttempt,type CreatorInfo} from "../shared/publishing";
import {PublishingAuth,ProviderError,request,responseJson} from "./publishing-auth";
import {renderTikTokCover} from "./tiktok-cover";
import {matchExport} from "../shared/video-match";
import type {PublishingState,LibraryVideo} from "../shared/publishing";

type Attempt=PublishAttempt&{session?:string;uploadVideo?:NonNullable<PublishPost["video"]>};
type Post=Omit<PublishPost,"attempts">&{attempts:Attempt[]};
const idSchema=z.string().uuid();
export class Publishing {
  private posts:Post[]=[];
  private writes=Promise.resolve();
  private busy=false;
  private scanning=false;
  private library:PublishingState["library"];
  private auth:PublishingAuth;
  private initialized?:Promise<void>;
  constructor(private dir:string,private grant:(p:string)=>string,private probe:(file:string)=>Promise<any>,private render?:(args:string[])=>Promise<unknown>){this.auth=new PublishingAuth(dir);}
  get uploading(){return this.busy;}
  async configSnapshot(){
    await this.init();
    if(this.busy||this.scanning)throw new Error("Đợi thao tác đăng video hoàn tất.");
    return {library:this.library,clients:this.auth.clientSettings()};
  }
  async restoreConfig(library:PublishingState["library"],clients?:ReturnType<PublishingAuth["clientSettings"]>){
    const before=await this.configSnapshot();
    if(clients)await this.auth.restoreClients(clients);
    if(library===before.library)return;
    this.library=library;
    try{
      if(library)await this.saveLibrary();
      else await fs.rm(path.join(this.dir,"library.json"),{force:true});
    }catch(e){
      this.library=before.library;
      if(clients)await this.auth.restoreClients(before.clients);
      throw e;
    }
  }
  private init(){return this.initialized??=(async()=>{
    await fs.mkdir(this.dir,{recursive:true});await this.auth.load();
    try{this.posts=JSON.parse(await fs.readFile(path.join(this.dir,"posts.json"),"utf8"));}
    catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw new Error("Không đọc được danh sách bài đăng. Dữ liệu được giữ nguyên.");}
    try{this.library=JSON.parse(await fs.readFile(path.join(this.dir,"library.json"),"utf8"));}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw new Error("Không đọc được thư viện thư mục.");}
    for(const p of this.posts)for(const a of p.attempts)if(a.state==="uploading"){a.state="unknown";a.message="Ứng dụng đã đóng khi tải. Kiểm tra trạng thái trước khi gửi lại.";}
  })();}
  private save(){
    const data=JSON.stringify(this.posts,null,2);
    const work=this.writes.catch(()=>{}).then(async()=>{const file=path.join(this.dir,"posts.json");await fs.writeFile(file+".tmp",data);await fs.rename(file+".tmp",file);});this.writes=work;return work;
  }
  private post(id:unknown){const p=this.posts.find(p=>p.id===idSchema.parse(id));if(!p)throw new Error("Không tìm thấy bài đăng.");return p;}
  private editable(p:Post){if(this.busy||p.attempts.some(a=>a.state!=="failed"))throw new Error("Bài đã gửi/đang xử lý. Xuất draft mới để tạo phiên bản nội dung khác.");}
  async list(){await this.init();for(const p of this.posts){if(p.thumbnail)this.grant(p.thumbnail);if(p.video)this.grant(p.video.path);}return {...this.auth.publicState(),library:this.library,posts:this.posts.map(p=>({...p,attempts:p.attempts.map(({session,...a})=>a)}))};}
  private async saveLibrary(){const file=path.join(this.dir,"library.json");await fs.writeFile(file+".tmp",JSON.stringify(this.library));await fs.rename(file+".tmp",file);}
  private pendingBundle(projectId:string){
    const waiting=this.posts.filter(post=>post.projectId===projectId&&post.bundle&&!post.draftPath&&!post.video&&!post.attempts.length);
    return waiting.length===1?waiting[0]:undefined;
  }
  async pendingName(projectId:string){
    await this.init();
    const bundle=this.pendingBundle(projectId)?.bundle;
    return bundle?path.basename(bundle):undefined;
  }
  async exportPost(p:Project,cover:string){
    await this.init();
    if(this.scanning||this.busy)throw new Error("Đợi tác vụ hiện tại hoàn tất.");
    this.scanning=true;
    try{
      const result=await dialog.showOpenDialog({
        title:"Chọn thư mục để lưu thumbnail, nội dung và video CapCut",
        properties:["openDirectory","createDirectory"],defaultPath:this.library?.root,
      });
      const folder=result.filePaths[0];
      if(result.canceled||!folder)return;
      const {title,description}=publication(p);
      if(!title.trim())throw new Error("Nhập tiêu đề trước khi xuất.");
      const waiting=this.posts.filter(post=>post.projectId===p.id&&!post.bundle&&!post.video&&!post.attempts.length);
      const draft=waiting.length===1?waiting[0]:undefined;
      const id=draft?.id??randomUUID();
      const stem=draft?.draftPath?path.basename(draft.draftPath):postFileName(title,id);
      const files=await writePostFiles(p,cover,folder,stem);
      const post:Post={id,projectId:p.id,projectName:p.title||title,createdAt:draft?.createdAt??new Date().toISOString(),
        draftPath:draft?.draftPath??"",bundle:files.base,title:title.trim().slice(0,100),description,
        caption:(title+"\n\n"+description).slice(0,2200),attempts:[]};
      const cached=path.join(this.dir,id+"-"+randomUUID()+path.extname(files.image));
      const previous=this.posts;
      try{
        await fs.copyFile(files.image,cached);
        post.thumbnail=cached;
        this.posts=[post,...previous.filter(item=>item.id!==id)];
        await this.save();
      }catch(e){
        this.posts=previous;
        await Promise.all([files.image,files.caption,cached].map(file=>fs.rm(file,{force:true})));
        throw e;
      }
      if(this.library?.root!==folder)this.library={root:folder,videos:[],errors:[],needsScan:true};
      else this.library.needsScan=true;
      await this.saveLibrary();
      return {folder,stem:path.basename(files.base)};
    }finally{this.scanning=false;}
  }
  async openVideo(file:unknown){
    await this.init();if(this.scanning||this.busy)throw new Error("Đợi tác vụ hiện tại hoàn tất.");
    const entry=this.library?.videos.find(v=>v.path===z.string().parse(file));if(!entry)throw new Error("Video không nằm trong thư viện.");
    const existing=this.posts.find(p=>p.id===entry.postId||p.video?.path===entry.path);if(existing)return existing.id;
    const id=randomUUID(),title=path.basename(entry.path,path.extname(entry.path)).slice(0,100);
    const p:Post={id,projectId:"",projectName:title,createdAt:new Date().toISOString(),draftPath:"",title,description:"",caption:"",attempts:[]};
    this.posts.unshift(p);
    try{await this.attachVideo(entry.path,p);}catch(e){this.posts=this.posts.filter(x=>x.id!==id);throw e;}
    entry.postId=id;entry.error=undefined;await this.saveLibrary();return id;
  }
  async createThumbnail(id:unknown,seconds:unknown){
    await this.init();const p=this.post(id);this.editable(p);
    if(!p.video||!this.render)throw new Error("Chọn video trước khi tạo ảnh bìa.");
    const time=z.number().finite().min(0).parse(seconds);if(time>=p.video.duration)throw new Error("Chọn khung hình trong video.");
    const dest=path.join(this.dir,p.id+"-"+randomUUID()+".jpg");
    try{
      await this.render(["-v","error","-y","-ss",String(time),"-i",p.video.path,"-frames:v","1","-vf","scale=1080:1080:force_original_aspect_ratio=decrease","-q:v","3",dest]);
      if((await fs.stat(dest)).size>2*1024*1024||nativeImage.createFromPath(dest).isEmpty())throw new Error("Không tạo được ảnh bìa hợp lệ.");
      this.editable(p);p.thumbnail=dest;await this.save();
    }catch(e){await fs.rm(dest,{force:true}).catch(()=>{});throw e;}
  }
  private async attachVideo(file:string,p:Post){
    this.editable(p);
    if(p.video&&path.resolve(p.video.path)!==path.resolve(file))throw new Error("Dự án đã có video khác. Chọn một lần export khác để tránh ghi đè.");
    const before=await fs.stat(file),info=await this.probe(file),v=info.streams?.find((s:any)=>s.codec_type==="video"),duration=Number(info.format?.duration);
    if(!v||!Number.isFinite(duration)||duration<=0)throw new Error("Không đọc được video. File có thể đang được CapCut xuất.");
    const hash=await this.hash(file),after=await fs.stat(file);
    if(before.size!==after.size||before.mtimeMs!==after.mtimeMs)throw new Error("Video đang thay đổi. Hãy quét lại sau khi xuất xong.");
    const rate=String(v.avg_frame_rate||v.r_frame_rate||"0/1").split("/").map(Number);
    this.editable(p);
    const prior=p.video;
    p.video={path:file,size:after.size,mtimeMs:after.mtimeMs,duration,width:v.width,height:v.height,hash,fps:rate[0]/(rate[1]||1),codec:v.codec_name||""};
    try{await this.save();}catch(e){p.video=prior;throw e;}
  }
  async matchVideo(file:unknown,id:unknown){
    await this.init();if(this.scanning)throw new Error("Đợi quét thư mục hoàn tất.");
    const entry=this.library?.videos.find(v=>v.path===z.string().parse(file));if(!entry)throw new Error("Video không nằm trong thư viện đã chọn.");
    const p=this.post(id);await this.attachVideo(entry.path,p);entry.postId=p.id;entry.error=undefined;await this.saveLibrary();
  }
  private async importPair(video:LibraryVideo,files:string[]){
    const base=video.path.slice(0,-path.extname(video.path).length);
    const text=files.find(f=>/\.txt$/i.test(f));
    const images=files.filter(f=>/\.(png|jpe?g)$/i.test(f));
    if(!text||!images.length)return;
    if(images.length!==1)throw new Error("Có nhiều ảnh cùng tên video. Hãy chọn ảnh bìa thủ công.");
    const image=images[0];
    if((await fs.stat(text)).size>65536)throw new Error("Nội dung đăng quá dài.");
    const content=(await fs.readFile(text,"utf8")).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").trim();
    const [title,...rest]=content.split("\n");
    const description=rest.join("\n").trim();
    if(!title?.trim()||title.length>160||description.length>5000)throw new Error("Kiểm tra lại tiêu đề và mô tả trong file TXT.");
    if((await fs.stat(image)).size>16*1024*1024||nativeImage.createFromPath(image).isEmpty())
      throw new Error("Ảnh bìa không hợp lệ.");
    const id=randomUUID();
    const thumbnail=path.join(this.dir,id+path.extname(image).toLowerCase());
    const post:Post={id,projectId:"",projectName:path.basename(base),draftPath:"",bundle:base,createdAt:new Date().toISOString(),
      title:title.trim().slice(0,100),description,caption:(title+"\n\n"+description).slice(0,2200),thumbnail,attempts:[]};
    await fs.copyFile(image,thumbnail);
    this.posts.unshift(post);
    try{await this.attachVideo(video.path,post);video.postId=id;}
    catch(e){this.posts=this.posts.filter(p=>p!==post);await fs.rm(thumbnail,{force:true});throw e;}
  }
  async scanFolder(choose:unknown=false){
    await this.init();if(this.scanning||this.busy)throw new Error("Đợi tác vụ hiện tại hoàn tất.");this.scanning=true;
    try{
      let root=this.library?.root;
      if(z.boolean().parse(choose)||!root){const result=await dialog.showOpenDialog({title:"Chọn thư mục tổng chứa video CapCut",properties:["openDirectory"]});if(result.canceled)return;root=result.filePaths[0];}
      // Check the root before replacing a previous scan (e.g. disconnected NAS).
      await fs.access(root!);const videos:LibraryVideo[]=[],errors:string[]=[];
      const pairs=new Map<string,string[]>();
      const baseKey=(file:string)=>file.slice(0,-path.extname(file).length).normalize("NFC").toLowerCase();
      const walk=async(dir:string):Promise<void>=>{
        let entries;try{entries=await fs.readdir(dir,{withFileTypes:true});}catch{errors.push("Không đọc được thư mục: "+dir);return;}
        for(const entry of entries){if(entry.isSymbolicLink())continue;const file=path.join(dir,entry.name);
          if(entry.isDirectory())await walk(file);
          else if(entry.isFile()&&/\.(mp4|mov|webm|m4v)$/i.test(entry.name))videos.push({path:file,relativePath:path.relative(root!,file)});
          else if(entry.isFile()&&/\.(txt|png|jpe?g)$/i.test(entry.name)){
            const key=baseKey(file);
            const items=pairs.get(key)??[];
            items.push(file);pairs.set(key,items);
          }
        }
      };
      await walk(root!);videos.sort((a,b)=>a.relativePath.localeCompare(b.relativePath));
      const candidates=new Map<string,string>();
      const byPost=new Map<string,number>();
      const count=new Map<string,number>();
      for(const v of videos)count.set(baseKey(v.path),(count.get(baseKey(v.path))??0)+1);
      for(const v of videos){
        const existing=this.posts.filter(p=>p.video&&path.resolve(p.video.path).toLowerCase()===v.path.toLowerCase());
        if(existing.length===1){v.postId=existing[0].id;continue;}
        if(existing.length>1){v.error="Video đã được ghép với nhiều bài đăng.";continue;}
        const id=matchExport(v.path,this.posts);
        if(!id)continue;
        const post=this.post(id);
        const files=pairs.get(baseKey(v.path));
        const hasPair=files?.some(f=>/\.txt$/i.test(f))&&files.some(f=>/\.(png|jpe?g)$/i.test(f));
        if(hasPair&&post.bundle?.normalize("NFC").toLowerCase()!==baseKey(v.path))continue;
        candidates.set(v.path,id);
        byPost.set(id,(byPost.get(id)??0)+1);
      }
      for(const v of videos){
        if(v.postId||v.error)continue;
        const id=candidates.get(v.path);
        const files=pairs.get(baseKey(v.path));
        if(files&&count.get(baseKey(v.path))!>1){v.error="Nhiều video cùng tên. Hãy chọn thủ công.";continue;}
        if(!id){
          if(files)try{await this.importPair(v,files);}catch(e){v.error=(e as Error).message;}
          continue;
        }
        if(byPost.get(id)!>1){v.error="Nhiều video cùng khớp dự án; hãy chọn thủ công.";continue;}
        try{await this.attachVideo(v.path,this.post(id));v.postId=id;}catch(e){v.error=(e as Error).message;}
      }
      this.library={root:root!,videos,errors};await this.saveLibrary();
    }finally{this.scanning=false;}
  }
  async capture(p:Project,draftPath:string,cover?:string){
    await this.init();const id=randomUUID(),meta=publication(p);
    const post=this.pendingBundle(p.id);
    if(post){
      post.draftPath=draftPath;
      try{await this.save();}catch(e){post.draftPath="";throw e;}
      return;
    }
    const thumbnail=cover?path.join(this.dir,id+(path.extname(cover).toLowerCase()===".png"?".png":".jpg")):undefined;
    if(thumbnail)await fs.copyFile(cover!,thumbnail);
    this.posts.unshift({id,projectId:p.id,projectName:p.title||meta.title,createdAt:new Date().toISOString(),draftPath,
      title:meta.title.slice(0,100),description:meta.description,caption:(meta.title+"\n\n"+meta.description).slice(0,2200),thumbnail,attempts:[]});
    try{await this.save();}catch(e){this.posts=this.posts.filter(p=>p.id!==id);throw e;}
  }
  async configure(platform:unknown,raw?:unknown){
    await this.init();const target=platformSchema.parse(platform);
    if(target==="youtube"){
      const result=await dialog.showOpenDialog({title:"Chọn OAuth Desktop JSON từ Google Cloud",properties:["openFile"],filters:[{name:"OAuth JSON",extensions:["json"]}]});
      if(result.canceled)return;
      const parsed=JSON.parse(await fs.readFile(result.filePaths[0],"utf8"));
      const config=z.object({client_id:z.string().endsWith(".apps.googleusercontent.com"),client_secret:z.string().min(1)}).parse(parsed.installed);
      await this.auth.configure(target,{clientKey:config.client_id,clientSecret:config.client_secret});
    }else await this.auth.configure(target,z.object({clientKey:z.string().trim().min(1).max(500),clientSecret:z.string().trim().min(1).max(1000)}).parse(raw));
  }
  async connect(platform:unknown){await this.init();await this.auth.connect(platformSchema.parse(platform));}
  async disconnect(id:unknown){await this.init();if(this.busy)throw new Error("Đợi lượt tải video hoàn tất.");await this.auth.disconnect(z.string().parse(id));}
  async edit(id:unknown,raw:unknown){await this.init();const p=this.post(id);this.editable(p);Object.assign(p,postEditSchema.parse(raw));await this.save();}
  async choose(id:unknown,kind:unknown){
    await this.init();const p=this.post(id);this.editable(p);const type=z.enum(["video","thumbnail"]).parse(kind);
    const result=await dialog.showOpenDialog({title:type==="video"?"Chọn video thành phẩm từ CapCut":"Chọn ảnh bìa PNG/JPG",properties:["openFile"],filters:[{name:type,extensions:type==="video"?["mp4","mov","webm"]:["png","jpg","jpeg"]}]});
    if(result.canceled)return;const file=result.filePaths[0];const stat=await fs.stat(file);
    if(type==="thumbnail"){
      if(stat.size>2*1024*1024||nativeImage.createFromPath(file).isEmpty())throw new Error("Thumbnail PNG/JPG hợp lệ, tối đa 2 MB.");
      const dest=path.join(this.dir,p.id+"-"+randomUUID()+path.extname(file));await fs.copyFile(file,dest);this.editable(p);p.thumbnail=dest;
    }else{
      const info=await this.probe(file),video=info.streams?.find((s:any)=>s.codec_type==="video");
      const duration=Number(info.format?.duration);
      if(!video||!Number.isFinite(duration)||duration<=0)throw new Error("Không đọc được video thành phẩm.");
      const hash=await this.hash(file),rate=String(video.avg_frame_rate||video.r_frame_rate||"0/1").split("/").map(Number);
      const fps=rate[0]/(rate[1]||1);
      this.editable(p);p.video={path:file,size:stat.size,mtimeMs:stat.mtimeMs,duration,width:video.width,height:video.height,hash,fps,codec:video.codec_name||""};
    }
    await this.save();
  }
  private async hash(file:string){const hash=createHash("sha256");for await(const bytes of createReadStream(file))hash.update(bytes);return hash.digest("hex");}
  private async unchanged(p:Post){
    if(!p.video)throw new Error("Chưa chọn video.");const stat=await fs.stat(p.video.path);
    if(stat.size!==p.video.size||stat.mtimeMs!==p.video.mtimeMs||await this.hash(p.video.path)!==p.video.hash)throw new Error("File đã thay đổi từ lúc chọn. Hãy chọn lại video trước khi đăng.");
  }
  private async tt(accountId:string,endpoint:string,body?:unknown){
    return (await responseJson(await request("https://open.tiktokapis.com/v2/post/publish/"+endpoint+"/",{method:"POST",headers:{Authorization:"Bearer "+await this.auth.token(accountId),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined}))).data;
  }
  async creator(accountId:unknown):Promise<CreatorInfo>{
    await this.init();const id=z.string().parse(accountId);if(this.auth.account(id).platform!=="tiktok")throw new Error("Chọn tài khoản TikTok.");
    return z.object({creator_nickname:z.string(),creator_username:z.string(),privacy_level_options:z.array(z.string()).min(1),comment_disabled:z.boolean(),duet_disabled:z.boolean(),stitch_disabled:z.boolean(),max_video_post_duration_sec:z.number().positive()}).parse(await this.tt(id,"creator_info/query"));
  }
  async send(raw:unknown){
    await this.init();if(this.busy)throw new Error("Đang tải video khác.");const input=sendSchema.parse(raw),p=this.post(input.postId),account=this.auth.account(input.accountId);
    this.busy=true;let attempt:Attempt|undefined;let uploadVideo:NonNullable<PublishPost["video"]>|undefined;
    try{
      const creator=account.platform==="tiktok"?await this.creator(account.id):undefined;
      validateSend(p,account,input,creator);await this.unchanged(p);
      if(this.posts.some(other=>other.id!==p.id&&other.video?.hash===p.video!.hash&&other.attempts.some(a=>a.accountId===account.id&&a.state!=="failed")))throw new Error("Video này đã được gửi vào kênh trong bài đăng khác.");
      if(account.platform==="youtube"&&p.thumbnail&&(await fs.stat(p.thumbnail)).size>2*1024*1024)throw new Error("Thumbnail YouTube quá 2 MB. Chọn ảnh nhỏ hơn.");
      if(account.platform==="tiktok"&&input.prependThumbnail){
        if(!this.render)throw new Error("Chưa cấu hình bộ tạo video TikTok.");
        uploadVideo=await renderTikTokCover(p.video!,p.thumbnail!,path.join(this.dir,randomUUID()+"-tiktok.mp4"),this.probe,this.render);
        uploadVideo.hash=await this.hash(uploadVideo.path);
        validateSend({...p,video:uploadVideo},account,{...input,prependThumbnail:false,coverMs:0},creator);
        await this.unchanged(p);
      }
      const token=await this.auth.token(account.id);
      attempt={id:randomUUID(),accountId:account.id,platform:account.platform,accountName:account.name,createdAt:new Date().toISOString(),state:"uploading",progress:0,privacy:input.privacy};p.attempts.push(attempt);await this.save();
      if(uploadVideo){attempt.uploadVideo=uploadVideo;await this.save();}
      if(account.platform==="youtube"){
        const response=await request("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Upload-Content-Type":this.mime(p.video!.path),"X-Upload-Content-Length":String(p.video!.size)},body:JSON.stringify({snippet:{title:p.title,description:p.description,categoryId:"22"},status:{privacyStatus:input.privacy,selfDeclaredMadeForKids:input.madeForKids,containsSyntheticMedia:input.synthetic}})});
        if(!response.ok){if(response.status>=400&&response.status<500)attempt.state="failed";await responseJson(response);}
        const session=response.headers.get("location");if(!session)throw new Error("YouTube không trả phiên tải video.");
        this.sessionUrl(session);attempt.session=safeStorage.encryptString(session).toString("base64");await this.save();
        await this.youtubeUpload(p,attempt,0);
      }else{
        const chunks=tiktokChunks((uploadVideo||p.video!).size);
        const data=await this.tt(account.id,"video/init",{post_info:{title:p.caption,privacy_level:input.privacy,disable_comment:!input.comment||creator!.comment_disabled,disable_duet:!input.duet||creator!.duet_disabled,disable_stitch:!input.stitch||creator!.stitch_disabled,video_cover_timestamp_ms:input.prependThumbnail?0:input.coverMs,brand_content_toggle:input.paidBrand,brand_organic_toggle:input.ownBrand,is_aigc:input.synthetic},source_info:{source:"FILE_UPLOAD",video_size:(uploadVideo||p.video!).size,chunk_size:chunks.chunk,total_chunk_count:chunks.count}});
        if(typeof data.publish_id!=="string"||!data.publish_id)throw new Error("TikTok chưa trả mã lượt đăng.");
        attempt.remoteId=data.publish_id;await this.save();
        attempt.session=safeStorage.encryptString(this.tiktokUrl(data.upload_url)).toString("base64");await this.save();
        await this.tiktokUpload(p,attempt,0);
        attempt.state="processing";attempt.message="TikTok đang xử lý; chưa xác nhận đã đăng.";
      }
      await this.save();
    }catch(e){if(attempt){if(attempt.state==="uploading")attempt.state=!attempt.remoteId&&!attempt.session&&e instanceof ProviderError&&e.status<500?"failed":"unknown";attempt.message=(e as Error).message;await this.save();}throw e;}
    finally{if(uploadVideo&&!attempt)await fs.rm(uploadVideo.path,{force:true}).catch(()=>{});this.busy=false;}
  }
  private mime(file:string){return /\.webm$/i.test(file)?"video/webm":/\.mov$/i.test(file)?"video/quicktime":"video/mp4";}
  private tiktokUrl(raw:string){const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||!(u.hostname==="tiktokapis.com"||u.hostname.endsWith(".tiktokapis.com")))throw new Error("Địa chỉ tải TikTok không hợp lệ.");return u.toString();}
  private async tiktokUpload(p:Post,a:Attempt,offset:number){
    if(a.uploadVideo)p={...p,video:a.uploadVideo};
    await this.unchanged(p);
    const chunks=tiktokChunks(p.video!.size);
    if(!Number.isSafeInteger(offset)||offset<0||offset>p.video!.size||offset!==p.video!.size&&!chunks.ranges.some(r=>r.start===offset))throw new Error("TikTok chưa xác nhận trọn phần đã tải. Kiểm tra lại sau; không tạo bài mới.");
    const upload=this.tiktokUrl(safeStorage.decryptString(Buffer.from(a.session!,"base64")));
    const file=await fs.open(p.video!.path,"r");try{
      for(const range of chunks.ranges.filter(r=>r.start>=offset)){
        const bytes=Buffer.alloc(range.end-range.start+1),read=await file.read({buffer:bytes,position:range.start});if(read.bytesRead!==bytes.length)throw new Error("File video thay đổi trong lúc tải.");
        const res=await request(upload,{method:"PUT",headers:{"Content-Type":this.mime(p.video!.path),"Content-Range":`bytes ${range.start}-${range.end}/${p.video!.size}`,"Content-Length":String(bytes.length)},body:bytes});
        if(!res.ok)throw new Error(`TikTok tải file HTTP ${res.status}. Kiểm tra trạng thái trước khi gửi lại.`);
        a.progress=Math.round((range.end+1)/p.video!.size*100);await this.save();
      }
    }finally{await file.close();}
  }
  private sessionUrl(session:string){const u=new URL(session);if(u.protocol!=="https:"||!(["www.googleapis.com","youtube.googleapis.com"].includes(u.hostname))||u.username||u.password)throw new Error("Phiên tải YouTube không hợp lệ.");return session;}
  private async youtubeUpload(p:Post,a:Attempt,start:number){
    const session=this.sessionUrl(safeStorage.decryptString(Buffer.from(a.session!,"base64"))),file=await fs.open(p.video!.path,"r");
    try{
      for(let offset=start;offset<p.video!.size;){
        const length=Math.min(8*1024*1024,p.video!.size-offset),bytes=Buffer.alloc(length);const read=await file.read({buffer:bytes,position:offset});if(read.bytesRead!==length)throw new Error("File video thay đổi trong lúc tải.");
        const res=await request(session,{method:"PUT",headers:{Authorization:"Bearer "+await this.auth.token(a.accountId),"Content-Type":this.mime(p.video!.path),"Content-Length":String(length),"Content-Range":`bytes ${offset}-${offset+length-1}/${p.video!.size}`},body:bytes});
        if(res.status===308){const end=Number(/bytes=0-(\d+)/.exec(res.headers.get("range")||"")?.[1]);if(!Number.isFinite(end)||end+1<=offset)throw new Error("YouTube chưa xác nhận phần đã tải.");offset=end+1;a.progress=Math.round(offset/p.video!.size*100);await this.save();}
        else{const result=await responseJson(res);await this.youtubeComplete(p,a,result.id);return;}
      }
    }finally{await file.close();}
  }
  private async youtubeComplete(p:Post,a:Attempt,id:string){
    if(!id||!/^[\w-]+$/.test(id))throw new Error("Chưa nhận được mã video YouTube.");
    a.remoteId=id;a.url="https://www.youtube.com/watch?v="+id;a.state="processing";a.progress=100;a.message="Đã tải; YouTube đang xử lý. Kiểm tra trạng thái để hoàn tất thumbnail.";a.thumbnailState=p.thumbnail?"pending":undefined;delete a.session;await this.save();
  }
  private async recoverYoutube(p:Post,a:Attempt){
    const channel=a.accountId.slice("youtube:".length);
    const headers={Authorization:"Bearer "+await this.auth.token(a.accountId)};
    const get=async (query:string)=>responseJson(await request("https://www.googleapis.com/youtube/v3/"+query,{headers}),"Kiểm tra YouTube");
    const channels=await get("channels?part=contentDetails&id="+encodeURIComponent(channel));
    const uploads=channels.items?.find((item:any)=>item.id===channel)?.contentDetails?.relatedPlaylists?.uploads;
    if(!uploads)throw new Error("Không đọc được danh sách video của kênh YouTube.");
    const playlist=await get("playlistItems?part=contentDetails&maxResults=50&playlistId="+encodeURIComponent(uploads));
    const ids=playlist.items.map((item:any)=>item.contentDetails.videoId);
    if(!ids.length)return;
    const videos=await get("videos?part=snippet,fileDetails&id="+encodeURIComponent(ids.join(",")));
    const matches=videos.items.filter((v:any)=>v.snippet?.channelId===channel&&v.snippet.title===p.title&&
      p.video&&Number(v.fileDetails?.fileSize)===p.video.size&&
      Math.abs(Date.parse(v.snippet.publishedAt)-Date.parse(a.createdAt))<=15*60*1000);
    if(matches.length!==1)return;
    const id=matches[0].id;
    if(this.posts.some(post=>post.attempts.some(other=>other.platform==="youtube"&&other.remoteId===id)))return;
    await this.youtubeComplete(p,a,id);
  }
  async refresh(postId:unknown,attemptId:unknown){
    await this.init();if(this.busy)throw new Error("Đang tải video. Đợi hoàn tất.");const p=this.post(postId),a=p.attempts.find(a=>a.id===idSchema.parse(attemptId));if(!a)throw new Error("Không tìm thấy lượt đăng.");
    this.busy=true;
    try{
      if(a.platform==="youtube"){
        if(!a.remoteId&&a.state==="unknown")await this.recoverYoutube(p,a);
        if(a.session&&!a.remoteId){
          const res=await request(this.sessionUrl(safeStorage.decryptString(Buffer.from(a.session,"base64"))),{method:"PUT",headers:{Authorization:"Bearer "+await this.auth.token(a.accountId),"Content-Length":"0","Content-Range":"bytes */"+p.video!.size}});
          if(res.status===308){
            const range=res.headers.get("range");
            const match=/^bytes=0-(\d+)$/.exec(range||"");
            const offset=match?Number(match[1])+1:0;
            if((range&&!match)||offset>=p.video!.size)throw new Error("YouTube chưa xác nhận mã video. Kiểm tra lại sau.");
            await this.unchanged(p);
            await this.youtubeUpload(p,a,offset);
            return;
          }
          else if(res.status===404||res.status===410){delete a.session;a.state="unknown";}
          else await this.youtubeComplete(p,a,(await responseJson(res)).id);
        }
        if(a.remoteId){
          const data=await responseJson(await request("https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id="+encodeURIComponent(a.remoteId),{headers:{Authorization:"Bearer "+await this.auth.token(a.accountId)}}));
          const status=data.items?.[0]?.status?.uploadStatus;
          a.state=status==="processed"?"published":["failed","rejected","deleted"].includes(status)?"failed":"processing";
          a.message=status==="processed"?"YouTube đã xử lý xong.":status==="uploaded"?"YouTube đã nhận video và đang xử lý.":"YouTube: "+(status||"chưa xác nhận");
          if(data.items?.[0]?.processingDetails?.processingStatus==="succeeded"&&p.thumbnail&&a.thumbnailState!=="applied"){
            try{await responseJson(await request("https://www.googleapis.com/upload/youtube/v3/thumbnails/set?uploadType=media&videoId="+encodeURIComponent(a.remoteId),{method:"POST",headers:{Authorization:"Bearer "+await this.auth.token(a.accountId),"Content-Type":/\.png$/i.test(p.thumbnail)?"image/png":"image/jpeg"},body:await fs.readFile(p.thumbnail)}));a.thumbnailState="applied";}
            catch{a.thumbnailState="failed";a.message="Video đã tải. Chưa đặt được thumbnail; bấm kiểm tra để thử lại hoặc chỉnh trong YouTube Studio.";}
          }
        }else a.message="Chưa xác minh được video trong 50 lượt tải gần nhất. Kiểm tra YouTube Studio rồi thử lại.";
      }else if(a.remoteId){
        const data=await this.tt(a.accountId,"status/fetch",{publish_id:a.remoteId});
        if(data.status==="PROCESSING_UPLOAD"&&a.session&&Number.isSafeInteger(data.uploaded_bytes)&&data.uploaded_bytes<(a.uploadVideo||p.video!).size){await this.tiktokUpload(p,a,data.uploaded_bytes);}
        a.state=data.status==="PUBLISH_COMPLETE"?"published":data.status==="FAILED"?"failed":"processing";
        if(a.state==="published"||a.state==="failed")delete a.session;
        a.message=data.status+(data.fail_reason?" · "+data.fail_reason:"");
        const ids=data.publicaly_available_post_id||data.publicly_available_post_id;
        if(ids?.[0]&&/^\d+$/.test(String(ids[0])))a.url="https://www.tiktok.com/@_/video/"+ids[0];
      }else a.message="Chưa có mã TikTok. Kiểm tra tài khoản trước khi tạo bài mới.";
      await this.save();
    }catch(e){a.message=(e as Error).message;await this.save();throw e;}
    finally{this.busy=false;}
  }
}
