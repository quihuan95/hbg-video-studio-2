import React,{useEffect,useState} from "react";
import {Link2,Paperclip,X} from "lucide-react";
import type {BriefSource,BriefDocument} from "../shared/types";

export function BriefSourcePicker({documents,append,link,setLink,children}:{
  children?:React.ReactNode;
  documents:BriefDocument[];append:(doc:BriefDocument)=>void;link:string;setLink:(text:string)=>void;
}){
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  const [connected,setConnected]=useState(false);
  const [error,setError]=useState("");
  const [source,setSource]=useState<BriefSource>();
  const [index,setIndex]=useState(0);
  const [text,setText]=useState("");
  const [pick,setPick]=useState("");
  useEffect(()=>{window.studio?.googleBrief?.("status").then(setConnected).catch(()=>{});},[]);
  const api=window.studio;
  function page(s:BriefSource,i:number){
    setIndex(i);setText(s.pages[i]?.text??"");setPick("");
  }
  async function load(url?:string){
    if(!api||busy)return;
    setBusy(true);setError("");
    if(url){setSource(undefined);setText("");setPick("");}
    try{
      const data=await api.readBrief(url);
      if(data){
        const name=data.name||(url?.includes("/spreadsheets/")?"Google Sheets":url?.includes("/document/")?"Google Docs":"Google Drive");
        setSource({...data,name});page(data,0);
      }
    }catch(e){setError((e as Error).message.replace(/^Error invoking remote method '[^']+': Error: /,""));}
    finally{setBusy(false);if(api.googleBrief)void api.googleBrief("status").then(setConnected).catch(()=>{});}
  }
  async function connect(){
    if(!api||busy)return;
    setBusy(true);setError("");
    try{setConnected(await api.googleBrief(connected?"disconnect":"connect"));}
    catch(e){setError((e as Error).message.replace(/^Error invoking remote method '[^']+': Error: /,""));}
    finally{setBusy(false);}
  }
  const excerpt=(pick||text).trim();
  const issue=excerpt.length>20000?"Quá 20.000 ký tự. Bôi đen phần cần dùng.":documents.length>=15?"Đã đủ 15 tài liệu. Hãy gỡ bớt tài liệu.":documents.some(d=>d.text===excerpt)?"Nội dung đã được gắn vào dự án.":"";
  return <div className="brief-sources">
    <div className="brief-tools">
      <button type="button" className="secondary" disabled={busy} onClick={()=>load()}><Paperclip size={16}/>Word / Excel</button>
      <button type="button" className="secondary" onClick={()=>{setShow(!show&&!link);if(link)setLink("");}}><Link2 size={16}/>Google Drive / Sheets / Docs</button>
      {children}
      {busy && <small role="status">Đang đọc tài liệu hoặc chờ kết nối…</small>}
    </div>
    {(show||link) && <div className="brief-google">
      <div className="brief-tools">
        <input aria-label="Link tài liệu Google" placeholder="Dán link chia sẻ Google vào đây…" value={link} onChange={e=>setLink(e.target.value)}
          onKeyDown={e=>{if(e.key==="Enter"&&link.trim()){e.preventDefault();void load(link.trim());}}}/>
        <button type="button" className="secondary" disabled={busy||!link.trim()} onClick={()=>load(link.trim())}>Đọc link</button>
      </div>
      <details><summary>{connected?"Đã kết nối Google":"Link riêng tư và thư mục Drive"}</summary>
        <p>Link công khai của từng file có thể đọc trực tiếp. Với file riêng tư hoặc thư mục, chọn JSON OAuth Desktop đã bật Google Drive API rồi cấp quyền chỉ đọc Drive trong trình duyệt. Phiên kết nối chỉ giữ trong bộ nhớ.</p>
        <button type="button" className="secondary" disabled={busy} onClick={connect}>{connected?"Ngắt kết nối":"Kết nối Google"}</button>
      </details>
    </div>}
    {error && <p role="alert">{error}</p>}
    {source && <div className="brief-excerpt">
      <div className="brief-actions"><b>{source.files?"Chọn tài liệu trong Drive":"Xem trước nội dung"}</b>
        <button type="button" aria-label="Đóng tài liệu" onClick={()=>setSource(undefined)}><X size={16}/></button></div>
      {source.files?<select aria-label="File trong Drive" value="" disabled={busy} onChange={e=>void load(e.target.value)}>
        <option value="" disabled>Chọn file hoặc thư mục…</option>{source.files.map(f=><option key={f.url} value={f.url}>{f.name}</option>)}
      </select>:<>
        <label>Trang tài liệu<select value={index} onChange={e=>page(source,Number(e.target.value))}>
          {source.pages.map((p,i)=><option key={i} value={i}>{p.name}</option>)}
        </select></label>
        <textarea rows={7} aria-label="Nội dung tài liệu" value={text} onChange={e=>{setText(e.target.value);setPick("");}}
          onSelect={e=>{const box=e.currentTarget;setPick(box.value.slice(box.selectionStart,box.selectionEnd));}}/>
        <div className="brief-actions">
          <small>{issue||"Chỉ lưu phần chọn trong dự án này. Chưa gửi AI."}</small>
          <button type="button" className="secondary" disabled={busy||!excerpt||!!issue}
            onClick={()=>{append({name:[source.name,source.pages[index].name].join(" · ").slice(0,512),text:excerpt,enabled:true});setSource(undefined);setLink("");setShow(false);setPick("");setText("");}}>
            {pick?"Thêm phần đã chọn":excerpt.includes("\t") && /time\s*(?:line|code)/i.test(excerpt) && /phân đoạn/i.test(excerpt)?"Gắn vào dự án và đọc kịch bản":"Gắn vào dự án"} ({excerpt.length.toLocaleString("vi-VN")} ký tự)
          </button>
        </div>
      </>}
    </div>}
  </div>;
}
