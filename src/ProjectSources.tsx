import React,{useEffect,useRef,useState} from "react";
import {Film,SlidersHorizontal,X} from "lucide-react";
import type {Project,Asset} from "../shared/types";
import {searchKey} from "../shared/stock-labels";
import {projectOnly,selectSources} from "../shared/project-sources";

type Props={project:Project;busy:boolean;apply:(p:Project,affected:number)=>Promise<void>};
function info(a:Asset,used:number[]){
  return <>
    {a.thumbnail?<img loading="lazy" alt="" src={"hbg-media://local/"+encodeURIComponent(a.thumbnail)}/>:<Film size={22}/>}
    <span><strong>{a.name}</strong><small>{a.kind==="image"?"Ảnh":(a.durationMs/1000).toFixed(1)+" giây"} · {used.length?"Đang dùng ở cảnh "+used.join(", "):"Chưa dùng trong kịch bản"}</small></span>
  </>;
}

export function ProjectSources({project:p,busy,apply}:Props){
  const active=p.assets.filter(a=>!a.placeholder&&!a.error);
  const files=[...active,...p.inactiveAssets??[]];
  const dialog=useRef<HTMLDialogElement>(null);
  const [selected,setSelected]=useState(new Set<string>());
  const [only,setOnly]=useState(false);
  const [query,setQuery]=useState("");
  const [open,setOpen]=useState(false);
  const [error,setError]=useState("");
  const used=new Map<string,number[]>();
  p.beats.forEach((b,i)=>{if(b.assetId)used.set(b.assetId,[...used.get(b.assetId)??[],i+1]);});
  const affected=p.beats.flatMap((b,i)=>used.has(b.assetId)&&active.some(a=>a.id===b.assetId)&&!selected.has(b.assetId)?[i+1]:[]);
  const shown=files.filter(a=>searchKey(a.path).includes(searchKey(query)));
  const all=shown.every(a=>selected.has(a.id));
  function toggle(items:Asset[],on:boolean){
    setSelected(prev=>{
      const next=new Set(prev);
      for(const a of items)if(on)next.add(a.id);else next.delete(a.id);
      return next;
    });
  }
  function edit(){
    setSelected(new Set(active.map(a=>a.id)));
    setOnly(projectOnly(p));
    setQuery("");setError("");setOpen(true);
  }
  useEffect(()=>{
    const el=dialog.current;
    if(open && el)el.showModal();
    return ()=>el?.close();
  },[open]);
  if(!files.length&&!p.projectSourcesOnly)return null;
  return <section className="source-box">
    <div className="source-bar">
      <div><strong>Footage được phép dùng · {active.length}/{files.length}</strong>
        <small>{projectOnly(p)?"Chỉ dùng file đã chọn":"Có thể lấy thêm từ kho chung khi thiếu cảnh"}</small></div>
      <button type="button" className="secondary" disabled={busy} onClick={edit}><SlidersHorizontal size={16}/>Chỉnh sửa footage</button>
    </div>
    {files.slice(0,3).map(a=><div key={a.id} className="source-file" title={a.path}>
      {info(a,used.get(a.id)??[])}<b>{active.includes(a)?"Đã bật":"Đã tắt"}</b>
    </div>)}
    {files.length>3 && <button className="secondary" disabled={busy} onClick={edit}>Xem tất cả {files.length} file</button>}
    {open && <dialog className="label-editor source-dialog" ref={dialog} aria-label="Chọn footage cho dự án" onCancel={e=>{e.preventDefault();if(!busy)setOpen(false);}}>
      <div className="scene-modal-head"><h2>Chọn footage cho dự án</h2>
        <button disabled={busy} aria-label="Đóng" onClick={()=>setOpen(false)}><X size={18}/></button>
      </div>
      <div className="source-controls">
        <label><input type="checkbox" checked={only} disabled={busy} onChange={e=>setOnly(e.target.checked)}/>Chỉ dùng những file đã chọn</label>
        <small>{only?"Không tự lấy thêm từ kho chung.":"Khi thiếu cảnh, có thể lấy thêm từ kho chung. File đã tắt sẽ được bỏ qua."}</small>
        <div className="source-bar"><input type="search" value={query} placeholder="Tìm theo tên hoặc đường dẫn…" aria-label="Tìm tư liệu trong dự án" onChange={e=>setQuery(e.target.value)}/>
          <button className="secondary" disabled={busy||!shown.length} onClick={()=>toggle(shown,!all)}>{all?"Bỏ chọn":"Chọn tất cả"} ({shown.length})</button>
        </div>
      </div>
      <div className="source-list">
        {shown.map(a=><label key={a.id} className="source-file" title={a.path}>
          {info(a,used.get(a.id)??[])}
          <input type="checkbox" aria-label={"Dùng "+a.name} disabled={busy} checked={selected.has(a.id)} onChange={e=>toggle([a],e.target.checked)}/>
        </label>)}
        {!shown.length && <p className="muted">Không tìm thấy file.</p>}
      </div>
      <div className="source-controls" role="status">
        {affected.length>0 && <p>Đổi hình ở cảnh {affected.join(", ")}. App sẽ tìm lại các cảnh thiếu từ dữ liệu đã phân tích. Giữ nguyên lời đọc và phụ đề.</p>}
        {!selected.size && only && <p>Chưa bật file nào. Dự án sẽ chờ bạn chọn tư liệu.</p>}
        <small>Thay đổi chỉ áp dụng cho dự án này. File gốc và kho footage vẫn được giữ.</small>
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="scene-modal-foot"><strong>Đã chọn {selected.size}/{files.length}</strong>
        <button className="secondary" disabled={busy} onClick={()=>setOpen(false)}>Hủy</button>
        <button className="primary" disabled={busy} onClick={async()=>{
          try{await apply(selectSources(p,selected,only),affected.length);setOpen(false);}
          catch(e){setError((e as Error).message);}
        }}>{busy?"Đang cập nhật…":affected.length?"Áp dụng và tìm lại":"Áp dụng"}</button>
      </div>
    </dialog>}
  </section>;
}
