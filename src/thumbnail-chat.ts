import type {Project,StudioApi} from "../shared/types";
import {thumbnailBrand,thumbnailFrames,thumbnailScript,type Thumbnail,type Concept,type ThumbInput,thumbnailRequest} from "../shared/thumbnail";
import {renderThumbnail} from "./ThumbnailStudio";

type Edit=NonNullable<ReturnType<typeof thumbnailRequest>>;

export async function chatThumbnail(api:StudioApi,p:Project,edit?:Edit,message=""):Promise<Thumbnail>{
  const previous=p.thumbnail;
  const frames=thumbnailFrames(p);
  const script=previous?.script||thumbnailScript(p);
  if(!script)throw new Error("Gửi kịch bản trước để tạo thumbnail.");
  const brand=previous?.concept.brand??thumbnailBrand(p,script);
  const mode:ThumbInput["mode"]=frames.length?"reference_assets":"illustrative_ai";
  const direct=!!edit?.scene||(!edit?.background&&!!(edit?.headline||edit?.scale||edit?.color));
  const changeBase=!previous||!!edit?.background;
  let concept:Concept|undefined=previous?.concept;
  let headline=edit?.headline||previous?.headline||"";
  let scene=edit?.scene;
  const style=edit?.color||edit?.scale?{
    color:edit.color??previous?.style?.color??"#FFFFFF",
    scale:edit.scale??previous?.style?.scale??1,
  }:previous?.style;
  if(!previous||!direct){
    const result=await api.analyzeThumbnail({
      script,brand,mode:changeBase?mode:previous!.concept.image_mode,headline:edit?.headline??"",
      frames:changeBase&&frames.length?frames.slice(0,200).map(({scene,visual})=>({scene,visual})):undefined,
      revision:previous?{request:message,previous:previous.concept,headline:previous.headline}:undefined,
    });
    const {scene:chosen,...analysis}=result;
    concept=analysis;
    scene??=chosen;
    if(!edit?.headline&&(!previous||!edit?.background||/không (?:ưng|thích)|làm lại|tạo lại/i.test(message)))headline=analysis.headline_lines.join("\n");
  }
  if(!concept||!headline.trim())throw new Error("Chưa có tiêu đề thumbnail.");
  let background=previous?.background,source=previous?.source;
  if(changeBase){
    const frame=scene?frames.find(f=>f.scene===scene):frames[0];
    if(edit?.scene&&!frame)throw new Error("Cảnh "+edit.scene+" chưa có footage thật. Hãy chọn cảnh khác.");
    if(!frame&&(concept.requires_reference||concept.missing||p.category==="event"||previous?.concept.requires_reference))
      throw new Error(concept.missing||"Kịch bản này cần ảnh thật. Hãy thêm footage hoặc chọn ảnh trong Xuất video.");
    if(!frame&&frames.length)throw new Error("Không tìm thấy khung hình được chọn. Hãy thử một cảnh khác.");
    if(frame&&previous&&edit?.background&&!edit.scene&&frame.scene===previous.scene){
      const other=frames.find(f=>f.scene!==previous.scene);
      if(!other)throw new Error("Chỉ có một cảnh thật. Hãy thêm footage hoặc chọn ảnh khác trong Xuất video.");
      scene=other.scene;
    }
    const picked=frames.find(f=>f.scene===scene)??frame;
    concept={...concept,image_mode:picked?"reference_assets":"illustrative_ai"};
    background=await api.thumbnailBackground(p,concept,picked?{file:picked.file,seconds:picked.seconds}:undefined,!!previous&&!picked);
    source=picked?.name.slice(0,512)??"Ảnh minh họa AI";
    scene=picked?.scene;
  }
  if(!background||!source)throw new Error("Chưa có nền thumbnail.");
  const file=await renderThumbnail(p.id,background,headline,style);
  return {concept,script,headline,background,file,source,scene:changeBase?scene:previous?.scene,style};
}
