import React,{useEffect,useState} from "react";
import type {Asset,Project,StockItem,ReusePolicy} from "../shared/types";
import {ScenePreview} from "./ScenePreview";

export function ReuseRules({value:p,update}:{value:ReusePolicy;update:(patch:Partial<ReusePolicy>)=>void}){
  const {reuseDays:days,reuseVideos:videos}=p;
  return <details className="reuse-rules">
    <summary>Quy tắc dùng lại footage · {days||videos?[days && days+" ngày",videos && videos+" video cùng thể loại"].filter(Boolean).join(" hoặc "):"Chỉ ghi lịch sử"}</summary>
    <div className="reuse-fields">
      <label>Thể loại mặc định<input maxLength={100} placeholder="Chung" value={p.genre} onChange={e=>update({genre:e.target.value})}/></label>
      <label>Số ngày chờ<input type="number" min={0} max={36500} value={days} onChange={e=>update({reuseDays:Math.min(36500,Math.max(0,Math.floor(+e.target.value)))})}/></label>
      <label>Số video xen giữa<input type="number" min={0} max={10000} value={videos} onChange={e=>update({reuseVideos:Math.min(10000,Math.max(0,Math.floor(+e.target.value)))})}/></label>
      <label>Phạm vi<select value={p.reuseWholeFile?"file":"cut"} onChange={e=>update({reuseWholeFile:e.target.value==="file"})}>
        <option value="cut">Đoạn trùng thời gian</option><option value="file">Cả file</option>
      </select></label>
    </div>
    <p>Áp dụng cho mọi dự án cùng thể loại. Dự án đã có thể loại riêng sẽ giữ nguyên thể loại đó. Đủ một trong hai mốc là được dùng lại. Đặt 0 để bỏ từng mốc. Mỗi dự án đã xuất chỉ tính một lần, kể cả khi xuất cả MP4 và CapCut.</p>
  </details>;
}

export function StockView({project,add}:{project:Project;add:(assets:Asset[])=>void}){
  const [rows,setRows]=useState<StockItem[]>();
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const [picked,setPicked]=useState(new Set<string>());
  const [limit,setLimit]=useState(36);
  useEffect(()=>{
    window.studio!.footageStock().then(setRows).catch(e=>setError(e.message));
  },[]);
  const current=new Set(project.assets.map(a=>a.path.toLowerCase()));
  const shown=(rows??[]).filter(({asset,uses,tags,analyzed})=>
    (filter==="all" || (filter==="used"?uses.length>0:filter==="unused"?!uses.length:filter==="done"?analyzed>0:!analyzed)) &&
    [asset.path,...tags,...uses.flatMap(u=>[u.title,u.genre,...u.codes])].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const available=shown.filter(r=>!r.asset.error&&!current.has(r.asset.path.toLowerCase()));
  const full=available.length>0 && available.every(r=>picked.has(r.asset.path));
  function toggle(items:StockItem[],remove:boolean){
    const next=new Set(picked);
    for(const r of items)if(remove)next.delete(r.asset.path);else next.add(r.asset.path);
    setPicked(next);
  }
  return <>
    <h1>Kho footage<span>.</span></h1>
    <p className="muted">{rows?rows.length+" file · "+rows.filter(r=>r.analyzed).length+" file có kết quả phân tích · "+rows.filter(r=>r.uses.length).length+" file có lịch sử xuất":"Đang đọc kho…"}</p>
    {error && <p role="alert">{error}</p>}
    <div className="stock-tools">
      <input type="search" placeholder="Tên file, đường dẫn, mã cảnh, dự án, thể loại…" aria-label="Tìm trong kho" value={query} onChange={e=>{setQuery(e.target.value);setLimit(36);}}/>
      <select aria-label="Lọc kho" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(36);}}>
        <option value="all">Tất cả file</option><option value="done">Đã phân tích</option><option value="pending">Chưa phân tích</option>
        <option value="used">Đã dùng</option><option value="unused">Chưa ghi nhận sử dụng</option>
      </select>
      <button className="secondary" disabled={!available.length} onClick={()=>toggle(available,full)}>{full?"Bỏ chọn":"Chọn tất cả"} ({available.length})</button>
      <button className="primary" disabled={!picked.size||picked.size+project.assets.length>5000} onClick={()=>add((rows??[]).filter(r=>picked.has(r.asset.path)).map(r=>({...r.asset,id:crypto.randomUUID()})))}>Thêm vào dự án ({picked.size})</button>
    </div>
    <p className="muted">{shown.length} kết quả. Kho gồm cả nhãn cũ. Tự điền chỉ dùng phân tích tương thích với tiêu chí hiện tại.</p>
    <div className="stock-grid">{shown.slice(0,limit).map(r=>{
      const {asset:a,uses,tags,analyzed}=r,selected=picked.has(a.path),existing=current.has(a.path.toLowerCase());
      return <article key={a.path} className="gallery-tile">
        <button className="gallery-open" disabled={existing||!!a.error} aria-pressed={selected} onClick={()=>toggle([r],selected)}>
          <span className="gallery-cover">{a.thumbnail && <img alt="" loading="lazy" src={"hbg-media://local/"+encodeURIComponent(a.thumbnail)} onError={e=>e.currentTarget.hidden=true}/>}
          <b>{existing?"Trong dự án":a.error?"Lỗi đọc file":selected?"✓ Đã chọn":"＋ Chọn"}</b></span>
          <strong title={a.name}>{a.name}</strong><small>{a.kind==="image"?"Ảnh":(a.durationMs/1000).toFixed(1)+" s"} · {analyzed?analyzed+" đoạn đã phân tích":"Chưa phân tích"}</small>
        </button>
        <details><summary>Chi tiết · {new Set(uses.map(u=>u.projectId)).size} dự án đã dùng</summary>
          <p>{a.path}</p>{a.error && <p>{a.error}</p>}
          {!!tags.length && <p>{tags.join(" · ")}</p>}
          <ScenePreview asset={a} start={0} duration={Math.min(15000,a.durationMs)}/>
          {uses.map((u,i)=><div key={i} className="stock-use"><b>{u.title} · {u.genre}</b>
            <p>{new Date(u.at).toLocaleString("vi-VN")} · {u.format}</p>
            <p>{u.startMs/1000}–{u.endMs/1000} s · {u.codes.join(", ")}</p>
            <ScenePreview asset={a} start={u.startMs} duration={u.endMs-u.startMs}/>
          </div>)}
        </details>
      </article>;
    })}</div>
    {shown.length>limit && <button className="secondary" onClick={()=>setLimit(limit+36)}>Xem thêm</button>}
  </>;
}
