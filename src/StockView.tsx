import React,{useEffect,useState} from "react";
import type {Asset,Project,StockItem,ReusePolicy} from "../shared/types";
import {labelKey,labelKinds,searchKey,type StockLabel} from "../shared/stock-labels";
import {ChevronDown,ChevronUp,Tags,X,Trash2,Undo2} from "lucide-react";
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

function LabelEditor({items,close,refresh}:{items:StockItem[];close:()=>void;refresh:(rows:StockItem[])=>void}){
  const dialog=React.useRef<HTMLDialogElement>(null);
  const [kind,setKind]=useState<StockLabel["kind"]>("Hội nghị / Sự kiện");
  const [text,setText]=useState("");
  const [add,setAdd]=useState<StockLabel[]>([]);
  const [remove,setRemove]=useState<StockLabel[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const existing=new Map<string,{label:StockLabel;count:number}>();
  for(const item of items)for(const label of item.labels){
    const key=labelKey(label);
    existing.set(key,{label,count:(existing.get(key)?.count??0)+1});
  }
  function additions(){
    const typed=text.split(/[,;\n]/).map(value=>({kind,value:value.trim()})).filter(l=>l.value);
    return [...new Map([...add,...typed].map(l=>[labelKey(l),l])).values()];
  }
  async function save(){
    const next=additions();
    if(next.some(l=>l.value.length>160)){setError("Mỗi nhãn tối đa 160 ký tự.");return;}
    setBusy(true);
    try {
      await window.studio!.editStockLabels(items.map(r=>r.asset.path),next,remove);
      refresh(await window.studio!.footageStock());
      close();
    }catch(e){setError((e as Error).message);setBusy(false);}
  }
  return <dialog ref={dialog} className="label-editor" aria-label="Gắn nhãn footage" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <div className="scene-modal-head"><h2>Gắn nhãn · {items.length} file</h2><button disabled={busy} aria-label="Đóng" onClick={close}><X size={17}/></button></div>
    <div className="label-body">
      {items.length===1 && <strong>{items[0].asset.name}</strong>}
      <p className="muted">Nhãn dùng chung cho mọi dự án và bản sao cùng nội dung. Nhãn mới được thêm vào tất cả file đã chọn.</p>
      <div className="label-fields">
        <label>Loại nhãn<select disabled={busy} value={kind} onChange={e=>{setAdd(additions());setText("");setKind(e.target.value as StockLabel["kind"]);}}>{labelKinds.map(k=><option key={k}>{k}</option>)}</select></label>
        <label>Tên nhãn<input autoFocus disabled={busy} value={text} placeholder="Nhập nhãn, ngăn cách bằng dấu phẩy" onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();setAdd(additions());setText("");}}}/></label>
      </div>
      <div className="stock-labels">{add.map(l=><button disabled={busy} key={labelKey(l)} onClick={()=>setAdd(add.filter(x=>x!==l))}>{l.kind} · {l.value}<X size={13}/></button>)}</div>
      <p>Nhãn hiện có · Bấm để gỡ hoặc giữ lại</p>
      <div className="stock-labels">{[...existing].map(([key,{label,count}])=>{
        const off=remove.some(l=>labelKey(l)===key);
        return <button disabled={busy} key={key} aria-pressed={off} className={off?"discard":""} onClick={()=>setRemove(off?remove.filter(l=>labelKey(l)!==key):[...remove,label])}>
          {label.kind} · {label.value}{items.length>1?" ("+count+")":""}{off?<Undo2 size={13}/>:<X size={13}/>}</button>;
      })}</div>
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="scene-modal-foot"><button className="secondary" disabled={busy} onClick={close}>Hủy</button><button className="primary" disabled={busy||(!additions().length&&!remove.length)} onClick={save}>Lưu nhãn</button></div>
  </dialog>;
}

function CardLabels({labels,filter}:{labels:StockItem["labels"];filter:(key:string)=>void}){
  const [expanded,setExpanded]=useState(false);
  const preview=2;
  const Icon=expanded?ChevronUp:ChevronDown;
  return <>
    {(expanded?labels:labels.slice(0,preview)).map(l=>
      <button type="button" key={labelKey(l)} title={l.kind+(l.auto?" · Tự động":" · Đã gắn")}
        className={l.auto?"auto":""} onClick={()=>filter(labelKey(l))}>{l.value}</button>)}
    {labels.length>preview && <button type="button" className="toggle-labels" aria-expanded={expanded}
      onClick={()=>setExpanded(open=>!open)}>
      {expanded?"Thu gọn":"+"+(labels.length-preview)+" nhãn"}<Icon size={14}/>
    </button>}
  </>;
}

export function StockView({project,add}:{project:Project;add:(assets:Asset[])=>void}){
  const [rows,setRows]=useState<StockItem[]>();
  const [error,setError]=useState("");
  const [editing,setEditing]=useState<StockItem[]>();
  const [tag,setTag]=useState("");
  const labels=React.useMemo(()=>new Map((rows??[]).flatMap(r=>r.labels.map(l=>[labelKey(l),l] as const))),[rows]);
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const anchor=React.useRef<string|null>(null);
  const [picked,setPicked]=useState(new Set<string>());
  const [removed,setRemoved]=useState<string[]>([]);
  const [saving,setSaving]=useState(false);
  async function changeStock(files:string[],remove=true){
    if(!files.length||saving)return;
    const target=files.length===1 ? files[0] : files.length+" file đã chọn";
    if(remove&&!window.confirm("Xóa khỏi kho footage?\n\n"+target+"\n\nKho sẽ ngừng gợi ý các file này. File gốc, dự án đã nhập, kết quả phân tích và lịch sử sử dụng vẫn được giữ."))return;
    setSaving(true);
    setError("");
    try{
      await window.studio!.setStockRemoved(files,remove);
      anchor.current=null;
      setRemoved(remove?files:[]);
      const affected=new Set(files);
      setPicked(prev=>new Set([...prev].filter(f=>!affected.has(f))));
      if(remove)setRows(prev=>prev?.filter(r=>!affected.has(r.asset.path)));
      else setRows(await window.studio!.footageStock());
    }catch(e){setError((e as Error).message);}
    finally{setSaving(false);}
  }
  const [limit,setLimit]=useState(36);
  useEffect(()=>{
    window.studio!.footageStock().then(setRows).catch(e=>setError(e.message));
  },[]);
  const current=new Set(project.assets.map(a=>a.path.toLowerCase()));
  const needle=searchKey(query);
  const unclassified=(row:StockItem)=>!row.labels.some(l=>!l.auto||l.kind!=="Khác");
  const pendingLabels=rows?.filter(unclassified).length??0;
  const shown=(rows??[]).filter(row=>filter!=="unclassified"||unclassified(row)).filter(({asset,uses,tags,analyzed,labels,code})=>
    (!tag||labels.some(l=>labelKey(l)===tag)) &&
    (filter==="all" || filter==="unclassified" || (filter==="used"?uses.length>0:filter==="unused"?!uses.length:filter==="done"?analyzed>0:!analyzed)) &&
    searchKey([code,asset.path,...tags,...labels.flatMap(l=>[l.kind,l.value]),...uses.flatMap(u=>[u.title,u.genre,...u.codes])].join(" ")).includes(needle));
  const available=shown.filter(r=>picked.has(r.asset.path)&&!r.asset.error&&!current.has(r.asset.path.toLowerCase()));
  const full=shown.length>0 && shown.every(r=>picked.has(r.asset.path));
  function clearSelection(){
    anchor.current=null;
    setPicked(new Set());
  }
  function selectAt(index:number,shift:boolean){
    const file=shown[index].asset.path;
    const start=shift ? shown.findIndex(r=>r.asset.path===anchor.current) : -1;
    if(start>=0){
      toggle(shown.slice(Math.min(start,index),Math.max(start,index)+1),false);
    }else{
      anchor.current=file;
      toggle([shown[index]],picked.has(file));
    }
  }
  function toggle(items:StockItem[],remove:boolean){
    const next=new Set(picked);
    for(const r of items)if(remove)next.delete(r.asset.path);else next.add(r.asset.path);
    setPicked(next);
  }
  return <>
    {editing && <LabelEditor items={editing} close={()=>setEditing(undefined)} refresh={data=>{setRows(data);setTag("");clearSelection();}}/>}
    <h1>Kho footage<span>.</span></h1>
    <p className="muted">{rows?rows.length+" file · "+rows.filter(r=>r.analyzed).length+" file có kết quả phân tích · "+rows.filter(r=>r.uses.length).length+" file có lịch sử xuất":"Đang đọc kho…"}</p>
    {error && <p role="alert">{error}</p>}
    <div className="stock-tools">
      <input type="search" placeholder="Tên file, hội nghị, địa điểm, nhãn, mã cảnh…" aria-label="Tìm trong kho" value={query} onChange={e=>{setQuery(e.target.value);clearSelection();setLimit(36);}}/>
      <select aria-label="Lọc kho" value={filter} onChange={e=>{setFilter(e.target.value);clearSelection();setLimit(36);}}>
        <option value="all">Tất cả file</option><option value="unclassified">Cần phân loại ({pendingLabels})</option><option value="done">Đã phân tích</option><option value="pending">Chưa phân tích</option>
        <option value="used">Đã dùng</option><option value="unused">Chưa ghi nhận sử dụng</option>
      </select>
      <select aria-label="Lọc theo nhãn" className="label-filter" value={tag} onChange={e=>{setTag(e.target.value);clearSelection();setLimit(36);}}>
        <option value="">Tất cả nhãn</option>
        {labelKinds.map(kind=>{
          const values=[...labels.values()].filter(l=>l.kind===kind).sort((a,b)=>a.value.localeCompare(b.value,"vi"));
          return values.length>0 && <optgroup key={kind} label={kind}>{values.map(l=><option key={labelKey(l)} value={labelKey(l)}>{l.value}</option>)}</optgroup>;
        })}
      </select>
      <button className="secondary" disabled={saving||!shown.length} onClick={()=>{anchor.current=null;toggle(shown,full);}}>{full?"Bỏ chọn":"Chọn tất cả"} ({shown.length})</button>
      <button className="primary" disabled={saving||!available.length||available.length+project.assets.length>5000} onClick={()=>add(available.map(r=>({...r.asset,id:crypto.randomUUID()})))}>Thêm vào dự án ({available.length})</button>
      {!!picked.size && !full && <button className="secondary" disabled={saving} onClick={clearSelection}>Bỏ chọn</button>}
      <button className="secondary" disabled={saving||!picked.size} onClick={()=>setEditing(shown.filter(r=>picked.has(r.asset.path)))}><Tags size={16}/>Gắn nhãn ({picked.size})</button>
      <button className="stock-remove" disabled={saving||!picked.size} onClick={()=>changeStock([...picked])}><Trash2 size={16}/>Xóa khỏi kho ({picked.size})</button>
    </div>
    {!!removed.length && <div className="stock-undo" role="status">Đã xóa {removed.length} file khỏi kho. File gốc vẫn còn trên máy.
      <button className="secondary" disabled={saving} onClick={()=>changeStock(removed,false)}><Undo2 size={15}/>Hoàn tác</button>
    </div>}
    <p className="muted">{shown.length} kết quả. Chọn file đầu, giữ Shift và bấm file cuối để chọn cả khoảng. Nhãn xanh nhạt do ứng dụng gợi ý, nhãn xanh lá do bạn gắn. Bấm nhãn để lọc.</p>
    <div className="stock-grid">{shown.slice(0,limit).map((r,index)=>{
      const {asset:a,uses,tags,analyzed}=r,selected=picked.has(a.path),existing=current.has(a.path.toLowerCase());
      return <article key={a.path} className="gallery-tile">
        <button className="gallery-open" disabled={saving} aria-pressed={selected} onClick={e=>selectAt(index,e.shiftKey)}>
          <span className="gallery-cover">{a.thumbnail && <img alt="" loading="lazy" src={"hbg-media://local/"+encodeURIComponent(a.thumbnail)} onError={e=>e.currentTarget.hidden=true}/>}
          </span>
          <strong title={a.name}>{a.name}</strong><small>{a.kind==="video"?r.code+" · ":""}{existing?"Trong dự án · ":a.error?"Lỗi đọc file · ":""}{a.kind==="image"?"Ảnh":(a.durationMs/1000).toFixed(1)+" s"} · {analyzed?analyzed+" đoạn đã phân tích":"Chưa phân tích"}</small>
        </button>
        <label className="stock-pick">
          <input type="checkbox" checked={selected} disabled={saving} aria-label={"Chọn "+a.name} onChange={e=>selectAt(index,(e.nativeEvent as MouseEvent).shiftKey)}/>
          {selected?"Đã chọn":"Chọn"}
        </label>
        <button type="button" disabled={saving} className="stock-remove stock-trash" title="Xóa khỏi kho" aria-label={"Xóa khỏi kho "+a.name} onClick={()=>changeStock([a.path])}><Trash2 size={16}/></button>
        <div className="stock-labels stock-card-labels">
          <CardLabels labels={r.labels} filter={key=>{setTag(tag===key?"":key);clearSelection();setLimit(36);}}/>
          <button className="edit-labels" disabled={saving} onClick={()=>setEditing([r])}><Tags size={14}/>Gắn nhãn</button>
        </div>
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
