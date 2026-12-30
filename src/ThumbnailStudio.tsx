import React,{useEffect,useRef,useState} from "react";
import {ArrowUp,Download,ImagePlus,Paperclip} from "lucide-react";
import type {Project,BriefSource} from "../shared/types";
import {thumbnailDescription,thumbnailScript,type Thumbnail} from "../shared/thumbnail";
import {searchKey} from "../shared/stock-labels";
import {ThumbnailChoices} from "./ThumbnailChoices";
import type {CoverScene} from "../shared/thumbnail-scenes";
import {chatThumbnail,selectScene,studioRequest,type SceneChoices} from "./thumbnail-chat";
import {renderThumbnail} from "./thumbnail-render";

const scriptRequest="Dùng mô tả trong kịch bản";
const media=(file:string)=>"hbg-media://local/"+encodeURIComponent(file);

export function ThumbnailStudio({project:p,apply,run}:{
  project:Project;apply:(patch:Partial<Project>)=>void;run:(work:()=>Promise<void>)=>Promise<void>;
}){
  const api=window.studio!;
  const saved=p.thumbnail;
  const [choices,setChoices]=useState<SceneChoices>();
  const [draft,setDraft]=useState("");
  const [pending,setPending]=useState("");
  const [error,setError]=useState("");
  const [preview,setPreview]=useState("");
  const [crop,setCrop]=useState("9 / 16");
  const [book,setBook]=useState<BriefSource>();
  const [page,setPage]=useState(0);
  const log=useRef<HTMLDivElement>(null);
  const script=book?.pages[page]?.text;
  const context=script?{...p,briefDocuments:[{enabled:true,text:script,name:book!.pages[page].name}]}:p;
  const description=React.useMemo(()=>thumbnailDescription(context),[p,script]);
  const hasScript=!!(script||description||thumbnailScript(p)||saved?.script);

  useEffect(()=>{
    if(log.current)log.current.scrollTop=log.current.scrollHeight;
  },[saved,pending,error,choices]);
  useEffect(()=>{
    if(saved)return;
    let current=true;
    setPreview("");
    if(p.beats.length)api.previewCover(p).then(file=>{if(current)setPreview(file);}).catch(()=>{});
    return ()=>{current=false;};
  },[saved,p.id,p.beats,p.assets,p.postTitle,p.ratio]);
  function work(message:string,task:()=>Promise<void>){
    void run(async()=>{
      setPending(message);setError("");
      try{await task();}
      catch(e){setError((e as Error).message.replace(/^Error invoking remote method .*?Error: /,""));}
      finally{setPending("");}
    });
  }
  async function save(thumbnail:Thumbnail){
    const patch={thumbnail};
    await api.save({...p,...patch});
    apply(patch);
  }
  useEffect(()=>{
    if(!saved||saved.frame===p.logo)return;
    work("Đang cập nhật khung logo…",async()=>{
      const file=await renderThumbnail(p.id,saved.background,saved.headline,saved.style,p.logo);
      await save({...saved,file,frame:p.logo});
    });
  },[saved,p.logo]);

  function send(request:string,chooseImage=false,frame?:CoverScene){
    request=request.trim();
    if(!request||pending)return;
    work(request,async()=>{
      const edit=studioRequest(request);
      if(!frame&&!chooseImage&&(edit.scene||edit.query!==undefined)){
        const result=await selectScene(api,p,edit,request);
        if(result.choices){
          setChoices(result.choices);
          setDraft("");
          return;
        }
        frame=result.frame;
      }
      const text=searchKey(request);
      const useScript=/\b(?:kich ban|file|sheet|bang)\b/.test(text)&&/\b(?:mo ta|prompt|dung|lay|theo)\b/.test(text);
      const sourceFile=chooseImage?await api.chooseThumbnailSource():undefined;
      if(chooseImage&&!sourceFile)return;
      const source=sourceFile?{file:sourceFile,seconds:0,name:sourceFile.split(/[\\/]/).pop()!}:undefined;
      const direction=edit.background&&!frame&&!source?(useScript?description:request):undefined;
      if(useScript&&!hasScript)throw new Error("Hãy đính kèm kịch bản hoặc mô tả ảnh trong chat.");
      const input=script||(useScript?thumbnailScript(context)||description:undefined);
      const thumbnail=await chatThumbnail(api,p,edit,request,{direction,source,frame,script:input,fromScript:useScript});
      const reply=frame?"Đã dùng "+frame.name+".":!edit.background&&saved?"Đã sửa chữ và giữ nguyên nền.":useScript&&description?
        "Đã dùng mô tả trong kịch bản.": "Đã tạo thumbnail từ "+thumbnail.source.toLowerCase()+".";
      thumbnail.turns=[...(saved?.turns??[]),{request,reply}].slice(-12);
      await save(thumbnail);
      setChoices(undefined);
      if(request===draft.trim())setDraft("");
    });
  }
  function attach(link?:string){
    work("Đang đọc kịch bản…",async()=>{
      const doc=await api.readBrief(link);
      if(!doc)return;
      if(!doc.pages.length)throw new Error("Chọn một file kịch bản hoặc trang tính.");
      setPage(0);setBook(doc);
      if(link)setDraft("");
    });
  }
  const file=saved?.file||preview;
  return <section className="thumb-studio">
    <h3>Thumbnail TikTok</h3>
    <div className="thumb-editor">
      <div className="thumb-chat">
        <div ref={log} className="thumb-log" role="log" aria-live="polite">
          {!choices&&!saved?.turns?.length&&<p>{saved?"Bạn muốn chỉnh ảnh hay sửa chữ trên thumbnail?":"Mô tả ảnh bạn muốn tạo hoặc dùng kịch bản có sẵn."}</p>}
          {saved?.turns?.map((turn,i)=><React.Fragment key={i}>
            <p className="thumb-user">{turn.request}</p><p>{turn.reply}</p>
          </React.Fragment>)}
          {choices&&!pending&&<p className="thumb-user">{choices.request}</p>}
          {pending&&<><p className="thumb-user">{pending}</p><p role="status">Đang xử lý…</p></>}
          {error&&<p role="alert">{error}</p>}
        </div>
        {choices&&<>
          <p className="thumb-question">{choices.reply}</p>
          <ThumbnailChoices key={choices.request} project={p} choices={choices}
            choose={frame=>send(choices.request,false,frame)}/>
        </>}
        {book&&<div className="thumb-source">
          <select aria-label="Trang kịch bản" value={page} onChange={e=>setPage(+e.target.value)}>
            {book.pages.map((item,i)=><option key={i} value={i}>{item.name}</option>)}
          </select>
          <button type="button" onClick={()=>setBook(undefined)}>Bỏ file</button>
        </div>}
        {hasScript&&<button type="button" className="thumb-script" onClick={()=>send(description?scriptRequest:"Tạo theo kịch bản")}>
          {description?scriptRequest:"Tạo từ kịch bản"}
        </button>}
        <div className="thumb-input">
          <textarea aria-label="Chat với AI về thumbnail" rows={3} maxLength={2000} value={draft}
            placeholder={saved?"Chọn cảnh khách, giữ nguyên chữ…":"Ví dụ: Pháo hoa trên vịnh, ánh vàng, góc nhìn từ trên cao…"}
            onChange={e=>setDraft(e.target.value)}
            onPaste={e=>{
              const text=e.clipboardData.getData("text").trim();
              if(/^https:\/\/docs\.google\.com\/spreadsheets\//i.test(text)){e.preventDefault();attach(text);}
            }}
            onKeyDown={e=>{
              if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(draft);}
            }}/>
          <div className="thumb-tools">
            <button type="button" title="Đính kèm kịch bản" aria-label="Đính kèm kịch bản" onClick={()=>attach()}><Paperclip size={18}/></button>
            <button type="button" title="Dùng ảnh thật" aria-label="Dùng ảnh thật" onClick={()=>send("Dùng ảnh thật",true)}><ImagePlus size={18}/></button>
            <button type="button" className="primary" disabled={!draft.trim()} onClick={()=>send(draft)}>Gửi <ArrowUp size={16}/></button>
          </div>
        </div>
        <small>Enter để gửi · Shift + Enter để xuống dòng</small>
      </div>
      <div className="thumb-preview">
        <div className="thumb-image" style={{aspectRatio:crop}}>
          {file?<img src={media(file)} alt="Ảnh bìa video"/>:<span>9:16 · 1080 × 1920</span>}
        </div>
        {saved&&<div className="thumb-crops">
          {["9 / 16","3 / 4","1 / 1"].map(r=><button type="button" key={r} aria-pressed={crop===r} onClick={()=>setCrop(r)}>{r.replace(" / ",":")}</button>)}
          <button type="button" title="Tải PNG" aria-label="Tải PNG" onClick={()=>work("Đang lưu ảnh…",async()=>{
            await api.downloadThumbnail(p.id,saved.file,saved.concept.brand+" "+saved.concept.topic,!!saved.frame);
          })}><Download size={16}/></button>
        </div>}
        <small>{saved?"Đã chọn cho lần xuất tiếp theo":preview?"Ảnh bìa tự động":""}</small>
        {p.logo?<small>Khung · {p.logo.split(/[\\/]/).pop()}</small>:<button type="button" className="secondary" onClick={()=>work("Chọn khung logo…",async()=>{
          const logo=await api.selectFile("logo");
          if(logo)apply({logo,brandApplied:true});
        })}>Chọn khung logo</button>}
      </div>
    </div>
  </section>;
}
