import {z} from "zod";
export type Platform="youtube"|"tiktok";
export const TIKTOK_COVER_SECONDS=0.5;
export const platformSchema=z.enum(["youtube","tiktok"]);
export const postEditSchema=z.object({title:z.string().trim().min(1).max(100),description:z.string().max(5000),caption:z.string().max(2200)});
export type PostEdit=z.infer<typeof postEditSchema>;
export interface PublishAccount {id:string;platform:Platform;name:string}
export interface PublishAttempt {
  id:string;accountId:string;platform:Platform;accountName:string;createdAt:string;
  state:"uploading"|"processing"|"published"|"failed"|"unknown";
  remoteId?:string;url?:string;message?:string;progress:number;privacy?:string;thumbnailState?:"pending"|"applied"|"failed";
}
export interface PublishPost extends PostEdit {
  id:string;projectId:string;projectName:string;createdAt:string;draftPath:string;
  bundle?:string;
  thumbnail?:string;video?:{path:string;size:number;mtimeMs:number;duration:number;width:number;height:number;hash:string;fps:number;codec:string};
  attempts:PublishAttempt[];
}
export interface CreatorInfo {creator_nickname:string;creator_username:string;privacy_level_options:string[];comment_disabled:boolean;duet_disabled:boolean;stitch_disabled:boolean;max_video_post_duration_sec:number}
export const sendSchema=z.object({postId:z.string().uuid(),accountId:z.string().min(1),privacy:z.string().min(1),
  consent:z.literal(true),madeForKids:z.boolean(),synthetic:z.boolean(),comment:z.boolean(),duet:z.boolean(),stitch:z.boolean(),
  ownBrand:z.boolean(),paidBrand:z.boolean(),coverMs:z.number().int().min(0),prependThumbnail:z.boolean().optional()});
export type SendPost=z.infer<typeof sendSchema>;
export interface LibraryVideo {path:string;relativePath:string;postId?:string;error?:string}
export interface PublishingState {posts:PublishPost[];accounts:PublishAccount[];configured:{youtube:boolean;tiktok:boolean};library?:{root:string;videos:LibraryVideo[];errors:string[];needsScan?:boolean}}
export interface PublishingApi {
  openLink(url:string):Promise<void>;
  list():Promise<PublishingState>;
  scanFolder(choose?:boolean):Promise<void>;
  matchVideo(file:string,postId:string):Promise<void>;
  openVideo(file:string):Promise<string>;
  createThumbnail(id:string,seconds:number):Promise<void>;
  configure(platform:Platform,config?:{clientKey:string;clientSecret:string}):Promise<void>;
  connect(platform:Platform):Promise<void>;
  disconnect(id:string):Promise<void>;
  edit(id:string,patch:PostEdit):Promise<void>;
  choose(id:string,kind:"video"|"thumbnail"):Promise<void>;
  creator(accountId:string):Promise<CreatorInfo>;
  send(input:SendPost):Promise<void>;
  refresh(postId:string,attemptId:string):Promise<void>;
}
export function tiktokChunks(size:number){
  if(!Number.isSafeInteger(size)||size<=0||size>4_000_000_000)throw new Error("TikTok: file phải lớn hơn 0 và không quá 4 GB.");
  const chunk=Math.min(size,32*1024*1024),count=Math.max(1,Math.floor(size/chunk));
  return {chunk,count,ranges:Array.from({length:count},(_,i)=>({start:i*chunk,end:i===count-1?size-1:(i+1)*chunk-1}))};
}
export function validateSend(post:PublishPost,account:PublishAccount,input:SendPost,creator?:CreatorInfo){
  if(!post.video)throw new Error("Chọn video thành phẩm từ CapCut trước.");
  if(post.attempts.some(a=>a.accountId===account.id&&a.state!=="failed"))throw new Error("Bài này đã gửi hoặc đang chờ xác minh ở kênh này. Kiểm tra trạng thái để tránh đăng trùng.");
  postEditSchema.parse(post);
  if(account.platform==="youtube"){
    if(!["private","unlisted","public"].includes(input.privacy))throw new Error("Chọn quyền riêng tư YouTube.");
  }else{
    tiktokChunks(post.video.size);
    if(!creator?.privacy_level_options.includes(input.privacy))throw new Error("Quyền riêng tư đã thay đổi. Chọn lại theo tài khoản TikTok.");
    if(input.prependThumbnail&&!post.thumbnail)throw new Error("Chọn ảnh thumbnail để chèn vào đầu video TikTok.");
    if(post.video.duration+(input.prependThumbnail?TIKTOK_COVER_SECONDS:0)>creator.max_video_post_duration_sec)throw new Error("Video dài hơn giới hạn tài khoản TikTok (tính cả ảnh bìa đầu video).");
    if(!["h264","hevc","vp8","vp9"].includes(post.video.codec)||post.video.fps<23||post.video.fps>60)throw new Error("TikTok cần H.264/H.265/VP8/VP9 và 23–60 fps.");
    if(post.video.width<360||post.video.height<360||post.video.width>4096||post.video.height>4096)throw new Error("TikTok cần mỗi chiều video từ 360 đến 4096 pixel.");
    if(!input.prependThumbnail&&input.coverMs>=post.video.duration*1000)throw new Error("Mốc ảnh bìa nằm ngoài video.");
    if(input.paidBrand&&input.privacy==="SELF_ONLY")throw new Error("Nội dung hợp tác trả phí không được chọn Chỉ mình tôi.");
  }
}
