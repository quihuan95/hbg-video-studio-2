import type {Project,StudioApi} from "../shared/types";
import {thumbnailDescription,thumbnailBrand,thumbnailFrames,thumbnailScript,type Thumbnail,type Concept,type ThumbInput,thumbnailRequest} from "../shared/thumbnail";
import {additionalFrames,matchScenes,sceneQuery,type CoverScene} from "../shared/thumbnail-scenes";
import {stockChoices,stockRequest} from "../shared/stock-chat";
import {usesTour} from "../shared/scene-library";
import {renderThumbnail} from "./thumbnail-render";
import {searchKey} from "../shared/stock-labels";

type Edit=NonNullable<ReturnType<typeof thumbnailRequest>>;

export function studioRequest(message:string){
  const text=searchKey(message);
  const edit=thumbnailRequest("Chỉnh thumbnail "+message,true);
  if(!edit)throw new Error("Hãy mô tả ảnh hoặc phần chữ bạn muốn chỉnh.");
  const query=sceneQuery(message);
  if(query!==undefined)return {...edit,query,background:true};
  if(edit.scene||/\b(?:giu (?:nguyen )?nen|khong (?:doi|thay) nen)\b/.test(text))return edit;
  const textOnly=/\b(?:chu|tieu de|headline|font|text)\b/.test(text)&&!edit.background
    &&!/\b(?:giu (?:nguyen )?chu|khong (?:doi|thay) chu)\b/.test(text);
  return {...edit,background:!textOnly};
}

export type SceneChoices={projectId:string;frames:CoverScene[];request:string;reply:string};

export async function selectScene(api:StudioApi,p:Project,edit:Edit,message:string){
  const {shots}=await api.analyzerSnapshot(p.scenePlan?.length?undefined:p.sceneGuide||undefined,usesTour(p));
  const fromStock=!edit.scene&&(stockRequest(message)==="select"||/\b(?:tu|trong|o) (?:kho|thu vien)\b/.test(searchKey(message)));
  const stock=fromStock?stockChoices(message,await api.footageStock()):undefined;
  if(stock?.missing)throw new Error("Không tìm thấy "+stock.missing+" trong kho footage.");
  const source=stock?{...p,assets:stock.items.map(row=>row.asset),beats:[]}:p;
  const frames=thumbnailFrames(source,shots);
  const extra=edit.scene?[]:additionalFrames(source,shots,frames);
  const all=[...frames,...extra];
  if(!all.length)throw new Error("Chưa có footage phù hợp. Hãy thêm video hoặc chọn ảnh thật.");
  const angle=searchKey(message).match(/\bgoc (\d+)\b/);
  const query=(edit.query??"").replace(/\b(?:trong|tu|o) (?:kho|thu vien).*$/,"").trim();
  let matches=edit.scene?frames.filter(f=>f.scene===edit.scene&&(!angle||f.angle===Number(angle[1]))):
    stock?.direct?all:matchScenes(all,query);
  if(!edit.scene&&!matches.length&&query){
    // Inspect actual video frames when names and saved analysis don't identify the subject.
    const candidates:CoverScene[]=[];
    for(const frame of all) {
      const asset=source.assets.find(a=>a.path===frame.file);
      if(!asset||asset.kind!=="video"||frame.shot||frame.scene) {
        candidates.push(frame);
        continue;
      }
      for(const fraction of [.2,.5,.8]){
        const seconds=Math.min(asset.durationMs*fraction,asset.durationMs-1)/1000;
        candidates.push({...frame,seconds,name:asset.name+" · "+seconds.toFixed(1)+"s"});
      }
    }
    for(let start=0;start<candidates.length;start+=12){
      const batch=candidates.slice(start,start+12);
      try{
        const selected=await api.matchThumbnailScenes(p,query,batch.map(({file,seconds})=>({file,seconds})));
        matches.push(...selected.map(i=>batch[i]));
      }catch(e){
        if(/Đã hủy tác vụ/.test((e as Error).message))throw e;
        break;
      }
    }
  }
  if(edit.scene&&!matches.length)throw new Error("Cảnh này chưa có footage thật. Hãy chọn cảnh khác.");
  if(matches.length===1)return {frame:matches[0]};
  const reply=matches.length?"Bạn muốn dùng cảnh nào cho thumbnail?":"Mình chưa xác định được cảnh phù hợp. Bạn chọn khung hình bên dưới nhé.";
  return {choices:{projectId:p.id,frames:matches.length?matches:all,request:message,reply}};
}

export async function chatThumbnail(api:StudioApi,p:Project,edit?:Edit,message="",options:{
  frame?:CoverScene; direction?:string; fromScript?:boolean; source?:{file:string;seconds:number;name:string}; script?:string;
}={}):Promise<Thumbnail>{
  const previous=p.thumbnail;
  const illustration=!options.frame&&!!options.direction&&!options.fromScript;
  const frames=options.frame?[options.frame]:illustration||options.source?[]:thumbnailFrames(p);
  const explicitAI=illustration&&!!edit?.background;
  const script=(options.script||thumbnailScript(p)||previous?.script||options.direction||
    options.source?.name||options.frame?.visual||options.frame?.name||"").slice(0,20000);
  if(!script)throw new Error("Gửi kịch bản trước để tạo thumbnail.");
  const brand=previous?.concept.brand??thumbnailBrand(p,script);
  const mode:ThumbInput["mode"]=frames.length||options.source?"reference_assets":"illustrative_ai";
  const direct=!!options.frame||!!edit?.scene||(!edit?.background&&!!(edit?.headline||edit?.scale||edit?.color));
  const changeBase=!previous||!!edit?.background||!!options.source;
  let concept:Concept|undefined=previous?.concept;
  let headline=edit?.headline||previous?.headline||"";
  let scene=options.frame?.scene||edit?.scene;
  const style=edit?.color||edit?.scale?{
    color:edit.color??previous?.style?.color??"#FFFFFF",
    scale:edit.scale??previous?.style?.scale??1,
  }:previous?.style;
  if(!previous&&options.frame){
    const title=(edit?.headline||p.postTitle||p.title||options.frame.description||options.frame.name).trim();
    headline=title.slice(0,80);
    concept={
      brand,topic:headline,format:"Ảnh bìa",headline_lines:[headline],
      hero_visual:options.frame.description.slice(0,240)||headline,supporting_visuals:[],
      layout:"Khung hình thật",palette:["#FFD34D","#FFFFFF"],image_mode:"reference_assets",
      constraints:[],logo_mode:"none",requires_reference:true,missing:"",
    };
  }else if(!previous||!direct){
    const result=await api.analyzeThumbnail({
      script,brand,illustration:explicitAI,direction:options.direction??(!previous?thumbnailDescription(p):undefined),
      mode:changeBase?mode:previous!.concept.image_mode,headline:edit?.headline??"",
      frames:changeBase&&frames.length&&!options.frame?frames.slice(0,200).map(({scene,visual})=>({scene,visual})):undefined,
      revision:previous?{request:message,previous:previous.concept,headline:previous.headline}:undefined,
    });
    const {scene:chosen,...analysis}=result;
    concept=explicitAI?{...analysis,requires_reference:false,missing:""}:analysis;
    scene??=chosen;
    if(!edit?.headline&&(!previous||options.fromScript||!edit?.background||/không (?:ưng|thích)|làm lại|tạo lại/i.test(message)))headline=analysis.headline_lines.join("\n");
  }
  if(!concept||!headline.trim())throw new Error("Chưa có tiêu đề thumbnail.");
  let background=previous?.background,source=previous?.source;
  if(changeBase){
    const frame=scene?frames.find(f=>f.scene===scene):frames[0];
    if(edit?.scene&&!frame)throw new Error("Cảnh "+edit.scene+" chưa có footage thật. Hãy chọn cảnh khác.");
    if(!explicitAI&&!options.source&&!frame&&(concept.requires_reference||concept.missing||p.category==="event"||previous?.concept.requires_reference))
      throw new Error(concept.missing||"Kịch bản này cần ảnh thật. Hãy thêm footage hoặc chọn ảnh trong Xuất video.");
    if(!frame&&frames.length)throw new Error("Không tìm thấy khung hình được chọn. Hãy thử một cảnh khác.");
    if(!options.frame&&!options.fromScript&&!options.source&&frame&&previous&&edit?.background&&!edit.scene&&frame.scene===previous.scene){
      const other=frames.find(f=>f.scene!==previous.scene);
      if(!other)throw new Error("Chỉ có một cảnh thật. Hãy thêm footage hoặc chọn ảnh khác trong Xuất video.");
      scene=other.scene;
    }
    const picked=options.frame??options.source??frames.find(f=>f.scene===scene)??frame;
    concept={...concept,image_mode:picked?"reference_assets":"illustrative_ai"};
    background=await api.thumbnailBackground(p,concept,picked?{file:picked.file,seconds:picked.seconds}:undefined,!!previous&&!picked);
    source=picked?.name.slice(0,512)??"Ảnh minh họa AI";
    scene=options.source?undefined:scene||frame?.scene||undefined;
  }
  if(!background||!source)throw new Error("Chưa có nền thumbnail.");
  const file=await renderThumbnail(p.id,background,headline,style,p.logo);
  return {concept,script,headline,background,file,source,frame:p.logo,turns:previous?.turns,scene:changeBase?scene:previous?.scene,style};
}
