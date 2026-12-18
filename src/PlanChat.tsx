import {parseFootageMessage,type PathScan} from "../shared/footage-paths";
import {addSources} from "../shared/project-sources";
import {sheetPlan,sheetPaths} from "../shared/sheet-plan";
import type {SceneDefinition} from "../shared/scene-library";
import React,{useEffect,useRef} from "react";
import {ArrowRight,Send,Sparkles,X,FolderOpen} from "lucide-react";
import {BriefSourcePicker} from "./BriefSourcePicker";
import {previousPlans} from "../shared/plan-memory";
import {planIssue,wantsFootage} from "../shared/plan-intent";
import type {Project} from "../shared/types";

export function PlanChatPanel({project:p,projects,change,send,apply,library,counts,analyzeButton,run}:{
  run:(fn:()=>Promise<void>)=>Promise<void>;
  counts?:ReturnType<typeof import("../shared/analyzer").analysisCounts>;analyzeButton:React.ReactNode;
  library:SceneDefinition[]; project:Project; projects:Project[]; change:(patch:Partial<Project>)=>void; send:(reference?:string)=>void;apply:()=>void;
}){
  const turns=p.planChat?.turns??[],draft=p.planChat?.proposal;
  const [link,setLink]=React.useState("");
  const {paths,text:request}=parseFootageMessage(p.briefDraft||"");
  const [scan,setScan]=React.useState<PathScan>();
  const [chosen,setChosen]=React.useState(new Set<string>());
  const [report,setReport]=React.useState("");
  const known=new Set([...p.assets,...p.inactiveAssets??[]].map(a=>a.path.toLowerCase()));
  const available=scan?.files.filter(f=>!known.has(f.toLowerCase()))??[];
  const selectedFiles=available.filter(f=>chosen.has(f));
  const inspect=()=>run(async()=>{
    const result=await window.studio!.scanFootagePaths(paths);
    setScan(result);setChosen(new Set(result.files));setReport("");
  });
  const importFiles=()=>run(async()=>{
    if(!scan || !selectedFiles.length)return;
    if(selectedFiles.length+p.assets.length>5000)throw new Error("Dự án chỉ chứa tối đa 5.000 file. Hãy bỏ chọn bớt.");
    const imported=await window.studio!.importScanned(scan.id,selectedFiles);
    const valid=imported.filter(a=>!a.error);
    const failures=imported.filter(a=>a.error);
    const retry=[...scan.sources.filter(r=>r.warning&&!r.resolved).map(r=>r.input),...failures.map(a=>a.path)];
    change({...addSources(p,valid),briefDraft:[request,...retry].filter(Boolean).join("\n")});
    setScan(undefined);
    setReport("Đã nhập "+valid.length+" file vào dự án. "+(failures.length?failures.length+" file không đọc được. ":"")+"Chưa gọi AI.");
  });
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
      } else if(!proposal && !attach)setSheetError("Không nhận ra bảng kịch bản. Hãy chọn trang có cột Timeline hoặc Timecode và Phân đoạn.");
    }catch(e){setSheetError((e as Error).message);}
    if(Object.keys(patch).length)change(patch);
  }
  const sourcePaths=React.useMemo(()=>Array.from(new Set(docs.filter(d=>d.enabled).flatMap(d=>{
    try{return sheetPaths(d.text);}catch{return [];}
  }))),[docs]);
  const attached=docs.filter(d=>d.enabled);
  const [reference,setReference]=React.useState<string>();
  const prior=React.useMemo(()=>previousPlans(request,p.id,projects),[request,p.id,projects]);
  const selected=reference===undefined?prior?.match:prior?.options.find(item=>item.id===reference);
  const revising=wantsFootage(request)||!!p.planChat?.footageMode;
  const needsAnalysis=revising&&counts?.complete===0;
  const blocked=needsAnalysis||!request||!!issue||!!(prior?.options.length&&!selected&&reference!=="skip");
  function submit(){
    if(paths.length){void inspect();return;}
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
          {d.enabled && d.text.includes("\t") && /time\s*(?:line|code)/i.test(d.text) && <button className="secondary" type="button" onClick={()=>readSheet(d)}>Đọc lại kịch bản từ bảng</button>}</details>
        <button type="button" title="Gỡ tài liệu" aria-label={"Gỡ "+d.name} onClick={()=>change({briefDocuments:docs.filter((_,j)=>i!==j)})}><X size={16}/></button>
      </div>)}
    </div>}
    <BriefSourcePicker link={link} setLink={setLink} documents={docs} append={doc=>readSheet(doc,true)}>
      {!!sourcePaths.length && !paths.length && (
        <button type="button" className="secondary" onClick={()=>{
          setScan(undefined);setReport("");
          change({briefDraft:[request,...sourcePaths].filter(Boolean).join("\n")});
        }}><FolderOpen size={16}/>Dùng {sourcePaths.length} đường dẫn footage từ bảng</button>
      )}
    </BriefSourcePicker>
    {sheetError && <p role="alert">{sheetError}</p>}
    {draft && <div className="brief-proposal">
      <div className="brief-actions"><strong>Bản đề xuất · {draft.rows.length} phân đoạn · {draft.duration}s {p.outroDurationMs && p.outro ? "(gồm "+p.outroDurationMs/1000+"s outro)" : ""} · {draft.ratio}</strong>
        <button className="primary" onClick={apply}>{draft.picks?"Dùng kịch bản và các đoạn đã chọn":"Dùng bản này và tìm footage"} <ArrowRight size={16}/></button>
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

    <textarea onPaste={e=>{
      const pasted=e.clipboardData.getData("text").trim();
      if(/^https:\/\/(?:drive|docs)\.google\.com\/\S+$/i.test(pasted)){e.preventDefault();setLink(pasted);}
    }} className="brief-request" aria-label="Tin nhắn cho trợ lý" rows={turns.length?3:5} maxLength={20000}
      placeholder={attached.length?"Bạn thấy phần nào trong tài liệu này nên đưa vào video?":turns.length?"Nhắn tiếp hoặc yêu cầu tạo phân cảnh…":"Mình đang làm video Gala. Theo bạn nên mở bằng cảnh hậu trường hay khoảnh khắc sân khấu lên đèn?"}
      value={p.briefDraft??""} onChange={e=>{setScan(undefined);setReport("");setReference(undefined);change({briefDraft:e.target.value});}}
      onKeyDown={e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing&&!e.repeat){e.preventDefault();void submit();}}}/>
    {report && <p role="status">{report}</p>}
    {paths.length>0 ? <div className="path-import">
      <div className="brief-actions">
        <strong>{paths.length} đường dẫn footage · Chỉ đọc trên máy</strong>
        <button type="button" className={scan?"secondary":"primary"} onClick={inspect}>{scan?"Quét lại":"Quét đường dẫn"}</button>
      </div>
      {scan && <>
        <div className="path-sources">{scan.sources.map(row=><div key={row.input}>
          <b>{row.count} file</b> · {row.input}
          {row.resolved && row.resolved[0].toUpperCase()!==row.input[0].toUpperCase() && <strong> → Tự đổi sang {row.resolved}</strong>}
          {row.warning && <span> · {row.warning}</span>}
        </div>)}</div>
        {scan.files.length>available.length && <small>Bỏ qua {scan.files.length-available.length} file đã có hoặc đã tắt trong dự án.</small>}
        {!!available.length && <details>
          <summary>Chọn file cần nhập ({selectedFiles.length}/{available.length})</summary>
          <button type="button" className="secondary" onClick={()=>setChosen(new Set(selectedFiles.length===available.length?[]:available))}>{selectedFiles.length===available.length?"Bỏ chọn tất cả":"Chọn tất cả"}</button>
          <div className="path-sources">{available.map(file=><label key={file}><input type="checkbox" checked={chosen.has(file)} onChange={e=>{
            const next=new Set(chosen);if(e.target.checked)next.add(file);else next.delete(file);setChosen(next);
          }}/>{file}</label>)}</div>
        </details>}
        <button type="button" className="primary" disabled={!selectedFiles.length} onClick={importFiles}>Nhập {selectedFiles.length} file vào dự án</button>
      </>}
      <div className="brief-actions"><small>Quét cả thư mục con. Nếu thiếu đường dẫn trên ổ NAS, tự thử X:, Y:, Z:.</small>
        <button type="button" className="secondary" onClick={()=>{setScan(undefined);change({briefDraft:request});}}>Bỏ đường dẫn</button>
      </div>
    </div> : <>
    <small className="field-hint">Có thể dán đường dẫn thư mục hoặc file footage, mỗi đường dẫn một dòng.</small>
    {prior && !prior.match && prior.options.length>0 && <div className="reference-picker">
      <b>{selected?"Tham khảo dự án trước":prior.options.length?"Chọn dự án tham khảo":"Chưa có dự án khác có phân cảnh"}</b>
      <select aria-label="Dự án tham khảo" value={selected?.id||(reference==="skip"?"skip":"")} onChange={e=>setReference(e.target.value)}>
        <option value="" disabled>Chưa xác định được dự án. Hãy chọn một bản dựng.</option>
        {prior.options.map(item=><option key={item.id} value={item.id}>{item.title} · {new Date(item.updatedAt).toLocaleDateString("vi-VN")}</option>)}
        <option value="skip">Tiếp tục không dùng mẫu</option>
      </select>
      {selected && <><p>{selected.style}</p><small>Chỉ lưu cấu trúc dựng vào ghi chú dự án này. Tài liệu, lời đọc và lịch sử cũ vẫn riêng tư.</small></>}
    </div>}
    {((wantsFootage(request)&&!!(p.beats.length||p.assets.length||p.scenePlan?.length))||p.planChat?.footageMode||draft?.picks) &&
      <div className="brief-actions">
        <p className="muted">Chỉ chọn footage đã phân tích trong dự án. AI nhận mô tả, mã cảnh và thời lượng, không nhận video.</p>
        {p.planChat?.footageMode && <button type="button" className="secondary" onClick={()=>change({planChat:{turns}})}>Thoát chế độ và bỏ đề xuất</button>}
      </div>}
    {needsAnalysis && <div className="analysis-guide" role="status">
      <span><strong>Đã nhập {counts.files} file · 0 đoạn đã phân tích</strong><br/>
        Bấm “Phân tích footage” tại đây rồi gửi lại yêu cầu khi có kết quả. Bước phân tích có thể phát sinh phí OpenAI.</span>
      {analyzeButton}
    </div>}
    {issue && <p className="muted" role="status">{issue}</p>}
    <div className="brief-actions"><small>Ctrl + Enter để gửi · {attached.length} tài liệu ({attached.reduce((n,d)=>n+d.text.length,0).toLocaleString("vi-VN")} ký tự) · Tối đa 1 lượt OpenAI.</small>
      <button className="primary" disabled={blocked} onClick={()=>void submit()}><Send size={15}/> Gửi yêu cầu</button>
    </div>
    </>}
  </section>;
}
