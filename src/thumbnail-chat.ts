import type {Project,StudioApi} from "../shared/types";
import {thumbnailDescription,thumbnailBrand,thumbnailFrames,thumbnailScript,type Thumbnail,type Concept,type ThumbInput,thumbnailRequest} from "../shared/thumbnail";
import {renderThumbnail} from "./thumbnail-render";
import {searchKey} from "../shared/stock-labels";

type Edit=NonNullable<ReturnType<typeof thumbnailRequest>>;

export function studioRequest(message:string){
  const text=searchKey(message);
  const edit=thumbnailRequest("Chỉnh thumbnail "+message,true);
  if(!edit)throw new Error("Hãy mô tả ảnh hoặc phần chữ bạn muốn chỉnh.");
  if(edit.scene||/\b(?:giu (?:nguyen )?nen|khong (?:doi|thay) nen)\b/.test(text))return edit;
  const textOnly=/\b(?:chu|tieu de|headline|font|text)\b/.test(text)&&!edit.background
    &&!/\b(?:giu (?:nguyen )?chu|khong (?:doi|thay) chu)\b/.test(text);
  return {...edit,background:!textOnly};
}

export async function chatThumbnail(api:StudioApi,p:Project,edit?:Edit,message="",options:{
  direction?:string; fromScript?:boolean; source?:{file:string;seconds:number;name:string}; script?:string;
}={}):Promise<Thumbnail>{
  const previous=p.thumbnail;
  const illustration=!!options.direction&&!(options.fromScript&&p.category==="event");
  const frames=illustration||options.source?[]:thumbnailFrames(p);
  const script=(options.script||thumbnailScript(p)||previous?.script||options.direction||options.source?.name||"").slice(0,20000);
  if(!script)throw new Error("Gửi kịch bản trước để tạo thumbnail.");
  const brand=previous?.concept.brand??thumbnailBrand(p,script);
  const mode:ThumbInput["mode"]=frames.length||options.source?"reference_assets":"illustrative_ai";
  const direct=!!edit?.scene||(!edit?.background&&!!(edit?.headline||edit?.scale||edit?.color));
  const changeBase=!previous||!!edit?.background||!!options.source;
  let concept:Concept|undefined=previous?.concept;
  let headline=edit?.headline||previous?.headline||"";
  let scene=edit?.scene;
  const style=edit?.color||edit?.scale?{
    color:edit.color??previous?.style?.color??"#FFFFFF",
    scale:edit.scale??previous?.style?.scale??1,
  }:previous?.style;
  if(!previous||!direct){
    const result=await api.analyzeThumbnail({
      script,brand,direction:options.direction??(!previous?thumbnailDescription(p):undefined),
      mode:changeBase?mode:previous!.concept.image_mode,headline:edit?.headline??"",
      frames:changeBase&&frames.length?frames.slice(0,200).map(({scene,visual})=>({scene,visual})):undefined,
      revision:previous?{request:message,previous:previous.concept,headline:previous.headline}:undefined,
    });
    const {scene:chosen,...analysis}=result;
    concept=analysis;
    scene??=chosen;
    if(!edit?.headline&&(!previous||options.fromScript||!edit?.background||/không (?:ưng|thích)|làm lại|tạo lại/i.test(message)))headline=analysis.headline_lines.join("\n");
  }
  if(!concept||!headline.trim())throw new Error("Chưa có tiêu đề thumbnail.");
  let background=previous?.background,source=previous?.source;
  if(changeBase){
    const frame=scene?frames.find(f=>f.scene===scene):frames[0];
    if(edit?.scene&&!frame)throw new Error("Cảnh "+edit.scene+" chưa có footage thật. Hãy chọn cảnh khác.");
    if(!options.source&&!frame&&(concept.requires_reference||concept.missing||p.category==="event"||previous?.concept.requires_reference))
      throw new Error(concept.missing||"Kịch bản này cần ảnh thật. Hãy thêm footage hoặc chọn ảnh trong Xuất video.");
    if(!frame&&frames.length)throw new Error("Không tìm thấy khung hình được chọn. Hãy thử một cảnh khác.");
    if(!options.fromScript&&!options.source&&frame&&previous&&edit?.background&&!edit.scene&&frame.scene===previous.scene){
      const other=frames.find(f=>f.scene!==previous.scene);
      if(!other)throw new Error("Chỉ có một cảnh thật. Hãy thêm footage hoặc chọn ảnh khác trong Xuất video.");
      scene=other.scene;
    }
    const picked=options.source??frames.find(f=>f.scene===scene)??frame;
    concept={...concept,image_mode:picked?"reference_assets":"illustrative_ai"};
    background=await api.thumbnailBackground(p,concept,picked?{file:picked.file,seconds:picked.seconds}:undefined,!!previous&&!picked);
    source=picked?.name.slice(0,512)??"Ảnh minh họa AI";
    scene=options.source?undefined:scene??frame?.scene;
  }
  if(!background||!source)throw new Error("Chưa có nền thumbnail.");
  const file=await renderThumbnail(p.id,background,headline,style,p.logo);
  return {concept,script,headline,background,file,source,frame:p.logo,turns:previous?.turns,scene:changeBase?scene:previous?.scene,style};
}
