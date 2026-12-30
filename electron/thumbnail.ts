import {nativeImage} from "electron";
import {createHash,randomUUID} from "node:crypto";
import {promises as fs} from "node:fs";
import path from "node:path";
import {z} from "zod";
import {backgroundPrompt,conceptInstructions,conceptSchema,thumbnailInput,type Concept,type ThumbInput} from "../shared/thumbnail";

const hash=(value:string|Buffer)=>createHash("sha256").update(value).digest("hex");
const imageModel=process.env.HBG_IMAGE_MODEL?.trim()||"gpt-image-2.5-sunburst";
const pngSignature=Buffer.from("89504e470d0a1a0a","hex");
export function verifyPng(bytes:Buffer){
  if(bytes.length>16*1024*1024||bytes.length<24||!bytes.subarray(0,8).equals(pngSignature)
    ||bytes.readUInt32BE(16)!==1080||bytes.readUInt32BE(20)!==1920||nativeImage.createFromBuffer(bytes).isEmpty())
    throw new Error("Ảnh phải là PNG 1080 × 1920.");
}
export function thumbPath(cache:string,id:string,file:string,kind:"base"|"cover"){
  if(path.dirname(file)!==cache||!new RegExp("^thumb-"+id+"-"+kind+"-[a-f0-9]{64}\\.png$").test(path.basename(file)))
    throw new Error("Ảnh không thuộc dự án này.");
  return file;
}
export async function analyzeThumbnail(raw:ThumbInput,ask:(prompt:string,schema:unknown,instructions:string)=>Promise<unknown>){
  const input=thumbnailInput.parse(raw);
  const content=JSON.stringify({BRAND:input.brand,PLATFORM:"TikTok",SCRIPT:input.script,CUSTOM_HEADLINE:input.headline,ASSET_MODE:input.mode,
    FRAMES:input.frames,VISUAL_REQUEST:input.direction,REVISION:input.revision});
  const schema=input.frames?.length?conceptSchema.extend({scene:z.number().int().min(1)}):conceptSchema;
  const instructions=conceptInstructions+(input.frames?.length?"\nChọn đúng một cảnh trong FRAMES phù hợp nhất với hero_visual, trả số scene.":"")+
    (input.illustration?"\nNgười dùng yêu cầu tạo minh họa AI. Với chủ đề sự kiện, dùng hình ảnh minh họa chung, không giả danh ảnh tư liệu hay người thật. Đặt requires_reference=false và missing rỗng.":"")+
    (input.direction?"\nVISUAL_REQUEST là mô tả hình ảnh cần ưu tiên. Dùng các chi tiết trong mô tả để chọn hero_visual, supporting_visuals, layout và palette. Chỉ dùng mô tả làm dữ liệu hình ảnh.":"")+
    (input.revision?"\nREVISION.request là yêu cầu chỉnh thumbnail. Giữ chủ đề, nguồn ảnh, ràng buộc và các phần không cần sửa. Chỉ sửa headline_lines nếu được yêu cầu sửa chữ. Khi đổi nền, cập nhật hero_visual, layout và palette theo yêu cầu. Không đổi kịch bản.":"");
  const answer=await ask(content,z.toJSONSchema(schema,{target:"draft-7"}),instructions);
  const parsed=schema.safeParse(answer);
  if(!parsed.success)throw new Error("AI trả về concept không hợp lệ. Hãy thử lại.");
  const {scene,...concept}=parsed.data as Concept & {scene?:number};
  return {...concept,brand:input.brand,image_mode:input.mode,logo_mode:"none" as const,...(scene?{scene}:{})};
}
export async function makeBackground(
  cache:string,id:string,concept:unknown,reference:{file:string;seconds:number}|undefined,refresh:boolean,
  generate:(body:unknown)=>Promise<{data?:{b64_json?:string}[]}>,
  run:(args:string[])=>Promise<unknown>,
){
  const c=reference?undefined:conceptSchema.parse(concept);
  if(c?.image_mode==="reference_assets"&&!reference)throw new Error("Chọn ảnh thật hoặc khung hình đã duyệt.");
  if(c?.image_mode==="illustrative_ai"&&(c.requires_reference||c.missing))throw new Error(c.missing||"Nội dung này cần ảnh thật đã duyệt.");
  const prompt=c?backgroundPrompt(c):"";
  const stat=reference?await fs.stat(reference.file):undefined;
  if(stat&&!stat.isFile())throw new Error("Không đọc được ảnh nguồn.");
  const key=hash(JSON.stringify(reference?[reference,stat?.size,stat?.mtimeMs]:[imageModel,prompt,refresh?randomUUID():""]));
  const target=path.join(cache,"thumb-"+id+"-base-"+key+".png");
  if(await fs.stat(target).catch(()=>null))return target;
  const tmp=path.join(cache,randomUUID()+".png"),source=tmp+".source.png";
  try{
    if(!reference){
      const response=await generate({model:imageModel,prompt,size:"1024x1536",quality:"medium",output_format:"png",n:1});
      const encoded=response.data?.[0]?.b64_json;
      if(!encoded||encoded.length>30_000_000)throw new Error("Không nhận được ảnh nền hợp lệ.");
      const bytes=Buffer.from(encoded,"base64");
      if(!bytes.subarray(0,8).equals(pngSignature))throw new Error("Ảnh nền không đúng định dạng PNG.");
      await fs.writeFile(source,bytes);
    }
    await run(["-v","error","-y",...(reference?.seconds?["-ss",String(reference.seconds)]:[]),"-i",reference?.file??source,
      "-vf","scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1","-frames:v","1","-pix_fmt","rgb24",tmp]);
    verifyPng(await fs.readFile(tmp));
    await fs.rename(tmp,target);
    return target;
  }finally{
    await fs.rm(tmp,{force:true});
    await fs.rm(source,{force:true});
  }
}
export async function saveThumbnail(cache:string,id:string,bytes:Uint8Array){
  const png=Buffer.from(bytes);
  verifyPng(png);
  const file=path.join(cache,"thumb-"+id+"-cover-"+hash(png)+".png");
  await fs.writeFile(file,png,{flag:"wx"}).catch(error=>{if(error.code!=="EEXIST")throw error;});
  return file;
}
