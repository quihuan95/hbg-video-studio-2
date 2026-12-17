import {sheetPlan} from "../shared/sheet-plan";
import type {SceneDefinition} from "../shared/scene-library";
import React,{useEffect,useRef} from "react";
import {ArrowRight,Send,Sparkles,X} from "lucide-react";
import {BriefSourcePicker} from "./BriefSourcePicker";
import {previousPlans} from "../shared/plan-memory";
import {planIssue} from "../shared/plan-intent";
import type {Project} from "../shared/types";

export function PlanChatPanel({project:p,projects,change,send,apply,library}:{
  library:SceneDefinition[]; project:Project; projects:Project[]; change:(patch:Partial<Project>)=>void; send:(reference?:string)=>void;apply:()=>void;
}){
  const turns=p.planChat?.turns??[],draft=p.planChat?.proposal;
  const [link,setLink]=React.useState("");
  const request=p.briefDraft?.trim()||"";
  const issue=request && planIssue(request);
  const docs=p.briefDocuments??[];
  const [sheetError,setSheetError]=React.useState("");
  function readSheet(doc:typeof docs[number],attach=false){
    const patch:Partial<Project>=attach?{briefDocuments:[...docs,doc]}:{};
    setSheetError("");
    try{
      const proposal=sheetPlan(doc.text,p,library);
      if(proposal && (!draft || window.confirm("Thay bản đề xuất hiện tại bằng kịch bản từ bảng?"))){
        patch.planChat={turns:[],...p.planChat,proposal};
      } else if(!proposal && !attach)setSheetError("Không nhận ra bảng kịch bản. Hãy chọn trang có cột Timeline và Phân đoạn.");
    }catch(e){setSheetError((e as Error).message);}
    if(Object.keys(patch).length)change(patch);
  }
  const attached=docs.filter(d=>d.enabled);
  const [reference,setReference]=React.useState<string>();
  const prior=React.useMemo(()=>previousPlans(request,p.id,projects),[request,p.id,projects]);
  const selected=reference===undefined?prior?.match:prior?.options.find(item=>item.id===reference);
  const blocked=!request||!!issue||!!(prior?.options.length&&!selected&&reference!=="skip");
  function submit(){
    if(!blocked)send(selected?.id);
  }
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
        <details><summary>{d.name} · {d.text.length.toLocaleString("vi-VN")} ký tự</summary><p>{d.text}</p>
          {d.enabled && d.text.includes("\t") && /timeline/i.test(d.text) && <button className="secondary" type="button" onClick={()=>readSheet(d)}>Đọc lại kịch bản từ bảng</button>}</details>
        <button type="button" title="Gỡ tài liệu" aria-label={"Gỡ "+d.name} onClick={()=>change({briefDocuments:docs.filter((_,j)=>i!==j)})}><X size={16}/></button>
      </div>)}
    </div>}
    <BriefSourcePicker link={link} setLink={setLink} documents={docs} append={doc=>readSheet(doc,true)}/>
    {sheetError && <p role="alert">{sheetError}</p>}
    {draft && <div className="brief-proposal">
      <div className="brief-actions"><strong>Bản đề xuất · {draft.rows.length} phân đoạn · {draft.duration}s {p.outroDurationMs && p.outro ? "(gồm "+p.outroDurationMs/1000+"s outro)" : ""} · {draft.ratio}</strong>
        <button className="primary" onClick={apply}>Dùng bản này và tìm footage <ArrowRight size={16}/></button>
      </div>
      <div className="brief-list">{draft.rows.map((r,i)=><div key={i}>
        <b>{i+1}. {r.name} · {r.seconds}s</b> <small>{r.codes}</small>
        <p>{r.visuals}</p>
        {r.voice && <p><b>Lời đọc</b> · {r.voice}</p>}
        {r.onScreen && <p><b>Chữ trên màn hình</b> · {r.onScreen}</p>}
      </div>)}</div>
    </div>}

    <textarea onPaste={e=>{
      const pasted=e.clipboardData.getData("text").trim();
      if(/^https:\/\/(?:drive|docs)\.google\.com\/\S+$/i.test(pasted)){e.preventDefault();setLink(pasted);}
    }} className="brief-request" aria-label="Tin nhắn cho trợ lý" rows={turns.length?3:5} maxLength={20000}
      placeholder={attached.length?"Bạn thấy phần nào trong tài liệu này nên đưa vào video?":turns.length?"Nhắn tiếp hoặc yêu cầu tạo phân cảnh…":"Mình đang làm video Gala. Theo bạn nên mở bằng cảnh hậu trường hay khoảnh khắc sân khấu lên đèn?"}
      value={p.briefDraft??""} onChange={e=>{setReference(undefined);change({briefDraft:e.target.value});}}
      onKeyDown={e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing&&!e.repeat){e.preventDefault();if(!blocked)void submit();}}}/>
    {prior && !prior.match && prior.options.length>0 && <div className="reference-picker">
      <b>{selected?"Tham khảo dự án trước":prior.options.length?"Chọn dự án tham khảo":"Chưa có dự án khác có phân cảnh"}</b>
      <select aria-label="Dự án tham khảo" value={selected?.id||(reference==="skip"?"skip":"")} onChange={e=>setReference(e.target.value)}>
        <option value="" disabled>Chưa xác định được dự án. Hãy chọn một bản dựng.</option>
        {prior.options.map(item=><option key={item.id} value={item.id}>{item.title} · {new Date(item.updatedAt).toLocaleDateString("vi-VN")}</option>)}
        <option value="skip">Tiếp tục không dùng mẫu</option>
      </select>
      {selected && <><p>{selected.style}</p><small>Chỉ lưu cấu trúc dựng vào ghi chú dự án này. Tài liệu, lời đọc và lịch sử cũ vẫn riêng tư.</small></>}
    </div>}
    {issue && <p className="muted" role="status">{issue}</p>}
    <div className="brief-actions"><small>Ctrl + Enter để gửi · {attached.length} tài liệu ({attached.reduce((n,d)=>n+d.text.length,0).toLocaleString("vi-VN")} ký tự) · Tối đa 1 lượt OpenAI.</small>
      <button className="primary" disabled={blocked} onClick={()=>void submit()}><Send size={15}/> Gửi yêu cầu</button>
    </div>
  </section>;
}
