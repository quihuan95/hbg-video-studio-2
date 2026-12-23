import {promises as fs} from "node:fs";
import {TIKTOK_COVER_SECONDS,type PublishPost} from "../shared/publishing";

// Produce a separate upload file; never modify the user's CapCut export.
export async function renderTikTokCover(video:NonNullable<PublishPost["video"]>,image:string,output:string,probe:(file:string)=>Promise<any>,run:(args:string[])=>Promise<unknown>){
  const info=await probe(video.path),hasAudio=info.streams?.some((s:any)=>s.codec_type==="audio");
  const width=Math.floor(video.width/2)*2,height=Math.floor(video.height/2)*2;
  const filter=`[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p,trim=duration=${TIKTOK_COVER_SECONDS},setpts=PTS-STARTPTS[cover];[1:v]scale=${width}:${height},setsar=1,fps=30,format=yuv420p,setpts=PTS-STARTPTS[main];[cover][main]concat=n=2:v=1:a=0[v]`+(hasAudio?`;[1:a:0]asetpts=PTS-STARTPTS,adelay=500|500[a]`:"");
  try{
    await run(["-v","error","-y","-loop","1","-framerate","30","-i",image,"-i",video.path,"-filter_complex",filter,"-map","[v]",...(hasAudio?["-map","[a]","-c:a","aac","-b:a","192k"]:[]),"-c:v","libx264","-preset","fast","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",output]);
    const rendered=await probe(output),stream=rendered.streams?.find((s:any)=>s.codec_type==="video"),duration=Number(rendered.format?.duration),stat=await fs.stat(output);
    if(!stream||!Number.isFinite(duration)||Math.abs(duration-video.duration-TIKTOK_COVER_SECONDS)>0.25)throw new Error("Không tạo được bản TikTok có ảnh bìa đúng thời lượng.");
    return {...video,path:output,size:stat.size,mtimeMs:stat.mtimeMs,duration,width:stream.width,height:stream.height,fps:30,codec:stream.codec_name};
  }catch(e){await fs.rm(output,{force:true}).catch(()=>{});throw e;}
}
