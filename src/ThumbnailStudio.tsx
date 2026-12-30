import React,{useEffect,useRef,useState} from "react";
import "@fontsource/be-vietnam-pro/900.css";
import type {Project,BriefSource} from "../shared/types";
import {brands,headlineLayout,thumbnailBrand,thumbnailScript,thumbnailFrames,type ThumbInput,type Thumbnail} from "../shared/thumbnail";

const font=(size:number)=>"900 "+size+'px "Be Vietnam Pro", "Noto Sans", Arial, sans-serif';
function paint(canvas:HTMLCanvasElement,image:HTMLImageElement,headline:string,style?:Thumbnail["style"]){
  const ctx=canvas.getContext("2d")!;
  const layout=headlineLayout(headline,(line,n)=>{ctx.font=font(n);return ctx.measureText(line).width;});
  const {lines}=layout;
  const size=Math.min(layout.size,Math.round(100*(style?.scale??1)));
  ctx.drawImage(image,0,0,1080,1920);
  const shade=ctx.createLinearGradient(0,430,0,1400);
  shade.addColorStop(0,"#08183800");shade.addColorStop(.36,"#071736b8");
  shade.addColorStop(.72,"#071736bf");shade.addColorStop(1,"#08183800");
  ctx.fillStyle=shade;ctx.fillRect(0,430,1080,970);
  const safe=ctx.createRadialGradient(0,240,20,0,240,480);
  safe.addColorStop(0,"#0b1a4254");safe.addColorStop(1,"#0b1a4200");
  ctx.fillStyle=safe;ctx.fillRect(0,0,480,720);
  ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.shadowColor="#0009";ctx.shadowBlur=16;ctx.shadowOffsetY=5;
  const gap=size*1.38;
  lines.forEach((line,i)=>{
    ctx.fillStyle=style?.color??(i===0?"#FFD34D":"#FFFFFF");
    ctx.font=font(i===0?size*1.1:size);
    ctx.fillText(line,540,907+(i-(lines.length-1)/2)*gap);
  });
  ctx.shadowBlur=0;ctx.shadowOffsetY=0;
}
async function png(canvas:HTMLCanvasElement){
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Không tạo được PNG.")),"image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
type Source={file:string;seconds:number;name:string};
export async function renderThumbnail(id:string,background:string,headline:string,style?:Thumbnail["style"]){
  const api=window.studio!;
  const image=new Image();
  image.src=await api.thumbnailData(id,background);
  await Promise.all([image.decode(),document.fonts.load(font(100),headline.normalize("NFC"))]);
  const canvas=document.createElement("canvas");
  canvas.width=1080;canvas.height=1920;
  paint(canvas,image,headline,style);
  return api.saveThumbnail(id,await png(canvas));
}
export function ThumbnailStudio({project:p,apply}:{project:Project;apply:(patch:Partial<Project>)=>void}){
  const api=window.studio!;
  const saved=p.thumbnail;
  const [script,setScript]=useState(saved?.script??thumbnailScript(p));
  const [brand,setBrand]=useState<ThumbInput["brand"]>(saved?.concept.brand??thumbnailBrand(p,script));
  const [mode,setMode]=useState<ThumbInput["mode"]>(saved?.concept.image_mode??"reference_assets");
  const [concept,setConcept]=useState(saved?.concept);
  const [headline,setHeadline]=useState(saved?.headline??"");
  const [background,setBackground]=useState(saved?.background??"");
  const [source,setSource]=useState<Source>();
  const [sourceName,setSourceName]=useState(saved?.source??"");
  const [workbook,setDocument]=useState<BriefSource>();
  const [status,setStatus]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [preview,setPreview]=useState(""),[crop,setCrop]=useState("9 / 16");
  const canvas=useRef<HTMLCanvasElement>(null);
  const [image,setImage]=useState<HTMLImageElement>();
  const assets=p.assets.filter(a=>!a.error&&!a.placeholder);
  const frames=thumbnailFrames(p);
  const sources=frames.length?frames:assets.map(a=>({file:a.path,seconds:a.kind==="image"?0:a.durationMs/2000,name:a.name}));
  function reset(){
    setConcept(undefined);setBackground("");setPreview("");setStatus("");setError("");
  }
  function loadText(value:string){
    setScript(value);setBrand(thumbnailBrand(p,value));setHeadline("");reset();
  }
  async function run(message:string,work:()=>Promise<void>){
    setBusy(true);setStatus(message);setError("");
    try{await work();}catch(e){setError((e as Error).message.replace(/^Error invoking remote method .*?Error: /,""));setStatus("");}
    finally{setBusy(false);}
  }
  function read(url?:string){
    void run("Đang đọc kịch bản…",async()=>{
      if(url&&!/[?#&]gid=\d+(?:[&#]|$)/.test(url))throw new Error("Dán link Google Sheets có gid của tab kịch bản.");
      const doc=await api.readBrief(url);
      if(!doc){setStatus("");return;}
      if(!doc.pages.length)throw new Error("Chọn một file kịch bản hoặc tab Google Sheets.");
      setDocument(doc);loadText(doc.pages[0].text);setStatus("Đã đọc "+doc.pages[0].name);
    });
  }
  async function analyze(){
    const result=await api.analyzeThumbnail({script,brand,mode,headline});
    setConcept(result);setHeadline(headline.trim()||result.headline_lines.join("\n"));
    setBackground("");setStatus("Đã phân tích kịch bản. Bạn có thể chỉnh chữ trước khi tạo ảnh.");
  }
  function generate(refresh=false){
    void run(mode==="illustrative_ai"?"Đang tạo ảnh minh họa…":"Đang ghép ảnh thật…",async()=>{
      if(!concept)throw new Error("Hãy phân tích kịch bản trước.");
      if(!headline.trim())throw new Error("Nhập tiêu đề thumbnail.");
      const ref=mode==="reference_assets"&&source?{file:source.file,seconds:source.seconds}:undefined;
      const file=await api.thumbnailBackground(p,concept,ref,refresh);
      setBackground(file);setSourceName(ref?source!.name:"Ảnh minh họa AI");setStatus("Đã tạo nền. Kiểm tra chữ và bố cục trước khi dùng.");
    });
  }
  useEffect(()=>{
    setImage(undefined);
    if(!background)return;
    let active=true;
    const image=new Image();
    image.onload=()=>{if(active)setImage(image);};
    image.onerror=()=>{if(active)setError("Không đọc được ảnh nền. Hãy tạo lại nền.");};
    api.thumbnailData(p.id,background).then(data=>{if(active)image.src=data;})
      .catch(()=>{if(active)setError("Không tìm thấy ảnh nền. Hãy tạo lại nền.");});
    return ()=>{active=false;};
  },[p.id,background]);
  useEffect(()=>{
    setPreview("");
    if(!canvas.current||!image||!background)return;
    let active=true;
    document.fonts.load(font(100),headline.normalize("NFC")).then(()=>{
      if(!active||!canvas.current)return;
      paint(canvas.current,image,headline,saved?.style);
      setPreview(canvas.current.toDataURL("image/jpeg",.9));setError("");
    }).catch(e=>{if(active)setError((e as Error).message);});
    return ()=>{active=false;};
  },[image,background,headline,saved?.style]);
  function finish(download:boolean){
    void run("Đang lưu ảnh…",async()=>{
      if(!concept||!preview||!canvas.current)return;
      const file=await api.saveThumbnail(p.id,await png(canvas.current));
      if(download){
        const target=await api.downloadThumbnail(p.id,file,brand+" "+concept.topic);
        setStatus(target?"Đã lưu "+target:"");return;
      }
      apply({thumbnail:{concept,background,file,headline:headline.trim(),script,source:sourceName,style:saved?.style}});
      setStatus("Đã chọn ảnh này cho lần xuất tiếp theo.");
    });
  }
  return <details className="thumb-studio">
    <summary>Thumbnail TikTok · {saved?"Đã chọn ảnh":"Tạo từ kịch bản"}</summary>
    <fieldset disabled={busy}>
      <div className="thumb-editor">
        <div className="thumb-form">
          <label>Kịch bản
            <textarea rows={4} maxLength={20000} value={script} placeholder="Dán kịch bản hoặc link Google Sheets có gid…" onChange={e=>{setDocument(undefined);loadText(e.target.value);}}
              onPaste={e=>{const text=e.clipboardData.getData("text").trim();if(/^https:\/\/docs\.google\.com\/spreadsheets\//i.test(text)){e.preventDefault();read(text);}}}/>
          </label>
          <div className="brief-actions">
            <button type="button" className="secondary" onClick={()=>read()}>Chọn Excel</button>
            {workbook&&workbook.pages.length>1&&<select aria-label="Trang kịch bản" onChange={e=>loadText(workbook.pages[+e.target.value].text)}>
              {workbook.pages.map((page,i)=><option value={i} key={i}>{page.name}</option>)}
            </select>}
          </div>
          <div className="two-cols">
            <label>Thương hiệu<select value={brand} onChange={e=>{setBrand(e.target.value as ThumbInput["brand"]);reset();}}>
              {brands.map(name=><option key={name}>{name}</option>)}
            </select></label>
            <label>Nguồn ảnh<select value={mode} onChange={e=>{setMode(e.target.value as ThumbInput["mode"]);reset();}}>
              <option value="reference_assets">Ảnh thật đã duyệt</option><option value="illustrative_ai">Minh họa AI</option>
            </select></label>
          </div>
          {mode==="reference_assets"&&<div className="brief-actions">
            {!!sources.length&&<select aria-label="Khung hình đã duyệt" value={source&&sources.some(item=>item.name===source.name&&item.file===source.file)?sources.findIndex(item=>item.name===source.name&&item.file===source.file):""} onChange={e=>{
              const item=sources[Number(e.target.value)];setSource(item);setBackground("");
            }}><option value="" disabled>Chọn khung hình</option>{sources.map((item,i)=><option value={i} key={i}>{item.name}</option>)}</select>}
            <button type="button" className="secondary" onClick={()=>run("Đang chọn ảnh…",async()=>{
              const file=await api.chooseThumbnailSource();if(file){setSource({file,seconds:0,name:file.split(/[\\/]/).pop()!});setBackground("");}setStatus("");
            })}>Chọn ảnh</button>
            {source&&<small>{source.name}</small>}
          </div>}
          <label>Chữ trên thumbnail<textarea rows={3} maxLength={160} value={headline} placeholder="Để trống để AI đề xuất · Tối đa 3 dòng" onChange={e=>{setHeadline(e.target.value);setStatus("");}}/></label>
          {concept&&<div className="thumb-concept"><strong>{concept.topic}</strong><p>{concept.hero_visual}</p>
            {!!concept.supporting_visuals.length&&<small>{concept.supporting_visuals.join(" · ")}</small>}
            {concept.missing&&<p role="alert">{concept.missing}</p>}
            {concept.requires_reference&&mode==="illustrative_ai"&&<p role="alert">Hãy chuyển sang ảnh thật đã duyệt.</p>}
          </div>}
          <div className="brief-actions">
            {!concept?<button className="primary" disabled={!script.trim()} onClick={()=>run("Đang phân tích…",analyze)}>Phân tích kịch bản</button>:
              <button className="primary" disabled={!headline.trim()||(mode==="reference_assets"?!source:concept.requires_reference||!!concept.missing)} onClick={()=>generate(!!background)}>{background?"Tạo lại nền":"Tạo thumbnail"}</button>}
            {saved&&<button className="secondary" onClick={()=>apply({thumbnail:undefined})}>Bỏ ảnh đã chọn</button>}
          </div>
          {status&&<small role="status">{status}</small>}
          {error&&<p role="alert">{error}</p>}
        </div>
        <div className="thumb-preview">
          <canvas hidden ref={canvas} width={1080} height={1920}/>
          <div className="thumb-image" style={{aspectRatio:crop}}>{preview?<img src={preview} alt="Thumbnail TikTok không logo"/>:<span>1080 × 1920 · Không logo</span>}</div>
          {preview&&<>
            <div className="thumb-crops">{["9 / 16","3 / 4","1 / 1"].map(r=><button type="button" key={r} aria-pressed={crop===r} onClick={()=>setCrop(r)}>{r.replace(" / ",":")}</button>)}</div>
            <small>{sourceName} · PNG 1080 × 1920</small>
            <button className="primary" onClick={()=>finish(false)}>Dùng khi xuất video</button>
            <button className="secondary" onClick={()=>finish(true)}>Tải PNG không logo</button>
          </>}
        </div>
      </div>
    </fieldset>
  </details>;
}
