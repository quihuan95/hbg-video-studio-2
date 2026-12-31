import React,{useEffect,useRef,useState} from "react";
import {ThumbnailChoices} from "./ThumbnailChoices";
import type {CoverScene} from "../shared/thumbnail-scenes";
import type {SceneChoices} from "./thumbnail-chat";
import {Send,Sparkles,X} from "lucide-react";
import {previousPlans} from "../shared/plan-memory";
import type {Project,StockItem} from "../shared/types";
import {stockChoices,stockSearch} from "../shared/stock-chat";

import { parseProjectSources } from "../shared/footage-paths";

function StockChoices({request,send}:{request:string;send:(message:string)=>void}){
  const [rows,setRows]=useState<StockItem[]>([]);
  const [query,setQuery]=useState("");
  const [limit,setLimit]=useState(6);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    window.studio?.footageStock().then(items=>{
      if(!active)return;
      const choices=stockChoices(request,items);
      setRows(choices.items.length?choices.items:stockChoices("",items).items);
    }).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[request]);
  const shown=stockSearch(rows,query);
  return <div className="chat-stock">
    {rows.length>1&&<input type="search" aria-label="Tìm video trong kho" placeholder="Tìm theo tên, mã hoặc nhãn…" value={query} onChange={e=>{setQuery(e.target.value);setLimit(6);}}/>}
    {error&&<small role="alert">{error}</small>}
    {!!rows.length&&!shown.length&&<small>Không có video khớp.</small>}
    <div className="chat-stock-list">
      {shown.slice(0,limit).map(({asset,code})=><button type="button" key={asset.path} onClick={()=>send("Dùng video "+code)}>
        {asset.thumbnail&&<img src={"hbg-media://local/"+encodeURIComponent(asset.thumbnail)} alt="" loading="lazy"/>}
        <span><strong>{asset.name}</strong><small>{code} · {(asset.durationMs/1000).toFixed(1)}s</small></span>
      </button>)}
    </div>
    {shown.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+12)}>Xem thêm</button>}
  </div>;
}

export function PlanChatPanel({project:p,projects,change,send,choices,choose}:{
  choices?:SceneChoices;choose:(frame:CoverScene)=>void;
  project:Project; projects:Project[]; change:(patch:Partial<Project>)=>void;
  send:(reference?:string,pasted?:string)=>void;
}){
  const turns=p.planChat?.turns??[];
  const request=p.briefDraft?.trim() || "";
  const docs=p.briefDocuments??[];
  const prior=previousPlans(parseProjectSources(request).text,p.id,projects);
  function submit(){if(request)send(prior?.match?.id);}
  const log=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight;},[p.planChat]);
  return <section className="card brief-chat">
    <div className="section-heading"><div className="section-icon"><Sparkles size={20}/></div>
      <div><h2>{p.beats.length?"Trợ lý dựng video":"Dựng video từ Google Sheets"}</h2>
        <p>{p.beats.length?"Nhắn yêu cầu chỉnh sửa hoặc dán link Sheet mới.":"Dán link Sheet để tự chọn footage, tạo voice và lắp phân cảnh."}</p>
      </div>
    </div>
    {!!turns.length && <div className="brief-log" ref={log} role="log">{turns.map((turn,i)=><React.Fragment key={i}>
      <p>{turn.request}</p><p>{turn.reply}</p>
    </React.Fragment>)}</div>}
    {p.thumbnail&&<div className="chat-thumbnail">
      <img src={"hbg-media://local/"+encodeURIComponent(p.thumbnail.file)} alt="Thumbnail của dự án"/>
      <div><strong>Thumbnail TikTok</strong><small>{p.thumbnail.source}</small>
        <small>Nhắn “Đổi chữ thumbnail thành…” hoặc “Dùng cảnh 2 làm ảnh bìa”.</small>
      </div>
    </div>}
    {choices&&<ThumbnailChoices key={choices.request} project={p} choices={choices} choose={choose}/>}
    {p.pendingStock&&<StockChoices key={p.pendingStock} request={p.pendingStock} send={message=>send(undefined,message)}/>}
    {!!docs.length && <div className="project-docs">
      <b>Tài liệu riêng của dự án</b>
      <small>Phần đang bật sẽ gửi kèm mỗi yêu cầu. Đây là bản lưu lúc nhập, không tự cập nhật từ link.</small>
      {docs.map((d,i)=><div key={i} className="project-doc">
        <button type="button" aria-pressed={d.enabled} onClick={()=>change({briefDocuments:docs.map((x,j)=>i===j?{...x,enabled:!x.enabled}:x)})}>{d.enabled?"Đang dùng":"Đã tắt"}</button>
        <details><summary>{d.name} · {d.text.length.toLocaleString("vi-VN")} ký tự</summary><p>{d.text}</p></details>
        <button type="button" title="Gỡ tài liệu" aria-label={"Gỡ "+d.name} onClick={()=>change({briefDocuments:docs.filter((_,j)=>i!==j)})}><X size={16}/></button>
      </div>)}
    </div>}
    {!!p.scenePlan?.length && <details className="brief-proposal">
      <summary>{p.scenePlan.length} phân đoạn · {p.duration}s · {p.ratio}</summary>
      <div className="brief-list">{p.scenePlan.map((r,i)=><div key={i}>
        <b>{i+1}. {r.name} · {r.seconds}s</b>
        <p>{r.visuals}</p>
        {r.voice && <p>{r.voice}</p>}
        {r.caption && <p>{r.caption}</p>}
        {r.onScreen && <p>{r.onScreen}</p>}
      </div>)}</div>
    </details>}

    <textarea onDragOver={e=>{if(e.dataTransfer.types.includes("Files"))e.preventDefault();}} onDrop={e=>{
      if(!e.dataTransfer.files.length)return;
      e.preventDefault();
      const files=Array.from(e.dataTransfer.files).map(file=>window.studio?.droppedSourcePath(file)).filter(Boolean);
      if(files.length)send(prior?.match?.id,[request,...files.map(file=>`"${file}"`)].filter(Boolean).join("\n"));
    }} onPaste={e=>{
      const pasted=e.clipboardData.getData("text").trim();
      const detected=parseProjectSources(pasted);
      if (!detected.text && (detected.links.length || detected.paths.length)) {
        e.preventDefault();
        send(prior?.match?.id,[request,pasted].filter(Boolean).join("\n"));
      }
    }} className="brief-request" aria-label="Tin nhắn cho trợ lý" rows={turns.length?3:5} maxLength={20000}
      placeholder={p.beats.length?"Bạn muốn chỉnh gì trong bản dựng?":"Dán link Google Sheets có tab cần dựng…"}
      value={p.briefDraft??""} onChange={e=>change({briefDraft:e.target.value})}
      onKeyDown={e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing&&!e.repeat){e.preventDefault();submit();}}}/>
    <div className="brief-actions brief-submit-row">
      <small>Ctrl + Enter để gửi</small>
      <button className="primary" disabled={!request} onClick={submit}><Send size={15}/>
        {request.includes("docs.google.com/spreadsheets/")?"Dựng từ Sheet":"Gửi yêu cầu"}
      </button>
    </div>
  </section>;
}
