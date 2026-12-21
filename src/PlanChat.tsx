import React,{useEffect,useRef} from "react";
import {ArrowRight,Send,Sparkles,X} from "lucide-react";
import {previousPlans} from "../shared/plan-memory";
import type {Project} from "../shared/types";

import { parseProjectSources } from "../shared/footage-paths";

export function PlanChatPanel({project:p,projects,change,send,apply}:{
  project:Project; projects:Project[]; change:(patch:Partial<Project>)=>void;
  send:(reference?:string,pasted?:string)=>void; apply:()=>void;
}){
  const turns=p.planChat?.turns??[],draft=p.planChat?.proposal;
  const request=p.briefDraft?.trim() || "";
  const docs=p.briefDocuments??[];
  const prior=previousPlans(parseProjectSources(request).text,p.id,projects);
  function submit(){if(request)send(prior?.match?.id);}
  const log=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight;},[p.planChat]);
  return <section className="card brief-chat">
    <div className="section-heading"><div className="section-icon"><Sparkles size={20}/></div>
      <div><h2>Trò chuyện với trợ lý dựng video</h2><p>Bạn có thể bàn ý tưởng, hỏi về tài liệu hoặc yêu cầu dựng phân cảnh. Bản dựng chỉ thay đổi khi bạn duyệt.</p></div>
    </div>
    {!!turns.length && <div className="brief-log" ref={log} role="log">{turns.map((turn,i)=><React.Fragment key={i}>
      <p>{turn.request}</p><p>{turn.reply}</p>
    </React.Fragment>)}</div>}
    {!!docs.length && <div className="project-docs">
      <b>Tài liệu riêng của dự án</b>
      <small>Phần đang bật sẽ gửi kèm mỗi yêu cầu. Đây là bản lưu lúc nhập, không tự cập nhật từ link.</small>
      {docs.map((d,i)=><div key={i} className="project-doc">
        <button type="button" aria-pressed={d.enabled} onClick={()=>change({briefDocuments:docs.map((x,j)=>i===j?{...x,enabled:!x.enabled}:x)})}>{d.enabled?"Đang dùng":"Đã tắt"}</button>
        <details><summary>{d.name} · {d.text.length.toLocaleString("vi-VN")} ký tự</summary><p>{d.text}</p></details>
        <button type="button" title="Gỡ tài liệu" aria-label={"Gỡ "+d.name} onClick={()=>change({briefDocuments:docs.filter((_,j)=>i!==j)})}><X size={16}/></button>
      </div>)}
    </div>}
    {draft && <div className="brief-proposal">
      <div className="brief-actions"><strong>Bản đề xuất · {draft.rows.length} phân đoạn · {draft.duration}s {p.outroDurationMs && p.outro ? "(gồm "+p.outroDurationMs/1000+"s outro)" : ""} · {draft.ratio}</strong>
        <button className="primary" onClick={apply}>Duyệt và dựng tự động · {p.exportMode==="mp4"?"MP4":"CapCut"} <ArrowRight size={16}/></button>
      </div>
      <div className="brief-list">{draft.rows.map((r,i)=><div key={i}>
        <b>{i+1}. {r.name} · {r.seconds}s</b> <small>{r.codes || "Tìm theo mô tả"}</small>
        <p>{r.visuals}</p>
        {draft.picks?.[i] && <p><b>Footage</b> · {p.assets.find(a=>a.id===draft.picks![i]!.assetId)?.name||"File không còn trong dự án"} · {(draft.picks[i].startMs/1000).toFixed(2)}–{(draft.picks[i].startMs/1000+r.seconds).toFixed(2)}s</p>}
        {draft.picks?.[i]===null && <p><b>Chưa có hình phù hợp</b> · {p.useFootagePlaceholders?"Dùng placeholder":"Chờ bổ sung footage"}</p>}
        {r.voice && <p><b>Lời đọc</b> · {r.voice}</p>}
        {r.caption && <p><b>Phụ đề tiếng Anh</b> · {r.caption}</p>}
        {r.onScreen && <p><b>Chữ trên màn hình</b> · {r.onScreen}</p>}
      </div>)}</div>
    </div>}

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
      placeholder="Nhập yêu cầu dựng, dán link kịch bản hoặc đường dẫn footage…"
      value={p.briefDraft??""} onChange={e=>change({briefDraft:e.target.value})}
      onKeyDown={e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing&&!e.repeat){e.preventDefault();submit();}}}/>
    <div className="brief-actions brief-submit-row">
      <small>Dán link, dán đường dẫn hoặc kéo file vào ô này. Nếu nhập kèm yêu cầu dựng, bấm Gửi yêu cầu.</small>
      <button className="primary" disabled={!request} onClick={submit}><Send size={15}/> Gửi yêu cầu</button>
    </div>
  </section>;
}
