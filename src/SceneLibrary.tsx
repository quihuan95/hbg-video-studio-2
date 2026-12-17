import {Search, Sparkles, ChevronDown, Film, Trash2, X, Play, Plus} from "lucide-react";
import React, {useEffect, useState} from "react";
import {isTourCode, searchScenes, catalogSchema, type PlanRow, type SceneCatalog, type SceneDefinition, type SceneFootage} from "../shared/scene-library";
import type {Asset} from "../shared/types";
import type {AnalyzerSnapshot, Shot} from "../shared/analyzer";
import {ScenePreview} from "./ScenePreview";
import {ShotVideo} from "./ShotVideo";

function tagStyle(group: string) {
  const hue = Array.from(group).reduce((hash, ch) => (hash * 31 + ch.charCodeAt(0)) % 360, 0);
  return {backgroundColor: `hsl(${hue} 68% 93%)`, color: `hsl(${hue} 58% 26%)`};
}

function SceneDialog({children, close}:{children:React.ReactNode; close:()=>void}) {
  const ref=React.useRef<HTMLDialogElement>(null);
  React.useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} className="scene-dialog" aria-labelledby="scene-title"
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    {children}
  </dialog>;
}

type LibraryAsset = SceneFootage & {thumbnail?:string};

function FootagePanel({row,pool,shots,attach,remove}: {
  row: SceneDefinition; pool: LibraryAsset[]; shots: Shot[];
  attach:(asset:SceneFootage)=>void; remove:(path:string)=>void;
}) {
  const [query,setQuery]=useState("");
  const [adding,setAdding]=useState(false);
  const [preview,setPreview]=useState<Shot|LibraryAsset>();
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const attached:LibraryAsset[]=row.footage ?? [];
  const choices=pool.filter(a=>!attached.some(f=>f.path===a.path));
  function changeMode(next:boolean) {
    setAdding(next); setQuery(""); setPreview(undefined); setError("");
  }
  async function browse() {
    setLoading(true); setError("");
    try {
      const [asset]=await window.studio!.importFootage(true);
      if(asset?.error) throw new Error(asset.error);
      if(asset){attach(asset);changeMode(false);}
    } catch(e){setError((e as Error).message);}
    finally {setLoading(false);}
  }
  const items:(Shot|LibraryAsset)[]=adding?choices:[...attached,...shots];
  const name=(item:Shot|LibraryAsset)=>"file" in item?item.file.split(/[\\/]/).pop() || item.file:item.name;
  const visible=items.filter(item=>name(item).toLowerCase().includes(query.trim().toLowerCase()));
  const thumbnails=new Map(pool.map(a=>[a.path,a.thumbnail]));
  return <div className="library-footage">
    <div className="gallery-toolbar">
      <h3>{adding?"Kho footage":"Footage của cảnh"} ({items.length})</h3>
      <button className="secondary" onClick={()=>changeMode(!adding)}>{adding?"Quay lại":<><Plus size={16}/>Bổ sung footage</>}</button>
      {adding && <button className="secondary" disabled={loading} onClick={browse}>{loading?"Đang đọc…":"Duyệt file mới"}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {preview ? <div className="gallery-player">
      <button className="secondary" onClick={()=>setPreview(undefined)}>← Về danh sách</button>
      <strong>{name(preview)}</strong>
      {"file" in preview ? <ShotVideo api={window.studio} shot={preview}/> :
        <ScenePreview autoOpen asset={preview} start={0} duration={Math.min(preview.durationMs || 5000,15000)}/>}
      {adding && "path" in preview && <button className="primary" onClick={()=>{attach(preview);changeMode(false);}}>Gắn vào mã cảnh</button>}
    </div> : <>
      {(adding || items.length>6) && <input type="search" aria-label="Tìm footage" placeholder="Tìm theo tên file…" value={query} onChange={e=>setQuery(e.target.value)}/>}
      {!visible.length && <p className="gallery-empty">{adding || query?"Không tìm thấy footage phù hợp.":"Chưa có footage. Chọn “Bổ sung footage” để thêm từ kho hoặc máy tính."}</p>}
      <div className="gallery-grid">{visible.map(item=>{
        const shot="file" in item;
        const thumb=shot?item.frames[0]?.path:item.kind==="image"?item.path:item.thumbnail || thumbnails.get(item.path);
        return <div className="gallery-tile" key={shot?item.id:item.path}>
          <button className="gallery-open" onClick={()=>setPreview(item)} title={name(item)}>
            <span className="gallery-cover">
              {thumb && <img loading="lazy" alt="" src={"hbg-media://local/"+encodeURIComponent(thumb)} onError={e=>e.currentTarget.hidden=true}/>}
              {(!thumb || shot || item.kind==="video") && <Play size={30}/>}
            </span>
            <strong>{name(item)}</strong>
            <small>{shot?(item.startMs/1000).toFixed(1)+"–"+(item.endMs/1000).toFixed(1)+" s · Khớp mã":item.kind==="image"?"Hình ảnh":(item.durationMs/1000).toFixed(1)+" s"}</small>
          </button>
          {!shot && <button className="gallery-action" onClick={()=>{if(adding){attach(item);changeMode(false);}else remove(item.path);}}>{adding?"Gắn vào mã cảnh":"Gỡ footage"}</button>}
        </div>;
      })}</div>
    </>}
  </div>;
}

export function SceneLibrary({catalog, assets, save}:{catalog:SceneCatalog; assets:Asset[]; save:(rows:SceneDefinition[],groups:string[])=>Promise<void>}) {
  const [rows,setRows] = useState(catalog.rows);
  const [groups,setGroups] = useState(catalog.groups);
  const [group,setGroup] = useState("");
  const [name,setName] = useState("");
  const [message,setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  const [stock,setStock]=useState<Asset[]>([]);
  const [snapshot,setSnapshot] = useState<AnalyzerSnapshot>();
  const [snapshotError,setSnapshotError] = useState("");
  useEffect(()=>{
    let active=true;
    window.studio?.footageStock().then(rows=>active && setStock(rows.map(r=>r.asset).filter(a=>!a.error))).catch(e=>active && setSnapshotError(e.message));
    window.studio?.analyzerSnapshot(undefined,"all").then(s=>active && setSnapshot(s)).catch(e=>active && setSnapshotError(e.message));
    return ()=>{active=false;};
  },[catalog]);
  const files: SceneFootage[] = (snapshot?.files ?? []).map(f=>({path:f.file,name:f.file.split(/[\\/]/).pop() || f.file,kind:"video",durationMs:f.durationMs}));
  const pool = [...new Map([...rows.flatMap(r=>r.footage ?? []),...files,...stock,...assets.filter(a=>!a.error && !a.placeholder)].map(a=>[a.path,a])).values()];
  function patch(index:number, change:Partial<SceneDefinition>) {
    setMessage("");
    setRows(current=>current.map((row,i)=>i===index?{...row,...change}:row));
  }
  function updateGroup() {
    const value=name.trim();
    if (!value || (groups.includes(value) && value!==group)) {setMessage("Nhập tên nhóm riêng biệt.");return;}
    setGroups(group ? groups.map(g=>g===group?value:g) : [...groups,value]);
    if (group) setRows(rows.map(r=>r.group===group?{...r,group:value}:r));
    setGroup(""); setName(""); setMessage("");
  }
  async function persist() {
    const parsed=catalogSchema.safeParse({rows,groups});
    if (!parsed.success) {const issue=parsed.error.issues[0];setMessage((typeof issue.path[1]==="number" ? "Dòng "+(issue.path[1]+1)+": " : "")+issue.message);return;}
    setSaving(true);
    try {await save(parsed.data.rows,parsed.data.groups);setOpenMedia("");setMessage("Đã lưu thư viện.");}
    catch(e) {setMessage((e as Error).message);}
    finally {setSaving(false);}
  }
  const [openMedia,setOpenMedia]=useState("");
  const [ids,setIds]=useState<string[]>(()=>catalog.rows.map(()=>crypto.randomUUID()));
  const [query,setQuery]=useState("");
  const [scope,setScope]=useState("all");
  const [searching,setSearching]=useState(false);
  const [answer,setAnswer]=useState<{key:string;codes?:string[];error?:string}>();
  const candidates=rows.map((r,i)=>({r,i})).filter(({r})=>scope==="all" ||
    (scope==="tour"?isTourCode(r.code):/^SC\d+$/i.test(r.code)));
  const definitions=candidates.map(({r:{code,group,include,exclude}})=>({code,group,include,exclude}));
  const key=JSON.stringify([query.trim(),scope,definitions]);
  const result=answer?.key===key?answer:undefined;
  const visible=result?.codes
    ? result.codes.map(code=>candidates.find(({r})=>r.code.trim().toUpperCase()===code)!.i)
    : searchScenes(definitions,query).map(index=>candidates[index].i);
  async function searchAI(){
    if(!query.trim()||searching||!candidates.length)return;
    const parsed=catalogSchema.safeParse({rows:definitions,groups});
    if(!parsed.success){setAnswer({key,error:"Hãy hoàn thiện mã, nhóm và mô tả cảnh trước khi tìm bằng AI."});return;}
    setSearching(true);
    try {
      if(!window.studio?.searchSceneCodes)throw new Error("Mở lại ứng dụng để dùng tìm kiếm AI.");
      setAnswer({key,codes:await window.studio.searchSceneCodes(query.trim(),parsed.data.rows)});
    } catch(e){setAnswer({key,error:(e as Error).message});}
    finally{setSearching(false);}
  }
  const active=ids.indexOf(openMedia);
  const row=rows[active];
  function header(row:SceneDefinition,i:number,canDelete:boolean) {
    return (
        <div className="scene-code-header">
          <input aria-label={"Mã cảnh dòng "+(i+1)} placeholder="Mã cảnh" value={row.code} onChange={e=>patch(i,{code:e.target.value})}/>
          <div className="scene-group-picker" style={tagStyle(row.group)}>
            <span className="scene-group-label" aria-hidden="true">{row.group || "Chọn nhóm…"}</span>
            <select className="group-tag" aria-label={"Nhóm dòng "+(i+1)} value={row.group} onChange={e=>patch(i,{group:e.target.value})}>
              {!row.group && <option value="" disabled>Chọn nhóm…</option>}
              {groups.map(g=>{
                const {color,backgroundColor}=tagStyle(g);
                return <option key={g} value={g} style={{"--dot":color,"--tint":backgroundColor} as React.CSSProperties}>{g}</option>;
              })}
            </select>
            <ChevronDown size={16} aria-hidden="true"/>
          </div>
          {canDelete && <button title={"Xóa mã "+row.code} aria-label={"Xóa mã "+row.code} onClick={()=>{setRows(rows.filter((_,j)=>i!==j));setIds(ids.filter((_,j)=>i!==j));}}><Trash2 size={16}/></button>}
        </div>
    );
  }
  return <section className="card"><h2>Thư viện mã cảnh</h2><p>SC01–SC12 cho sự kiện · TR01–TR20 cho tour. Một đoạn có thể mang nhiều mã. Sau khi sửa tiêu chí, phân tích lại footage để cập nhật nhãn.</p>
    <fieldset disabled={saving}><details className="group-manager"><summary>Quản lý nhóm phân cảnh</summary>
      <div className="group-tags">{groups.map(g=><button key={g} className="group-tag" style={tagStyle(g)} aria-pressed={group===g} onClick={()=>{setGroup(g);setName(g);}}>{g}</button>)}</div>
      <label>{group ? "Đổi tên nhóm" : "Tên nhóm mới"}<input value={name} maxLength={160} onChange={e=>setName(e.target.value)}/></label>
      <div className="missing-footage-actions"><button className="secondary" disabled={!name.trim()} onClick={updateGroup}>{group ? "Đổi tên" : "Thêm nhóm"}</button>
      {group && <><button className="secondary" onClick={()=>{setGroup("");setName("");}}>Hủy chọn</button>
      <button className="delete-action" disabled={rows.some(r=>r.group===group)} onClick={()=>{setGroups(groups.filter(g=>g!==group));setGroup("");setName("");}}>Xóa nhóm</button>
      {rows.some(r=>r.group===group) && <small>Chuyển các mã sang nhóm khác trước khi xóa nhóm.</small>}</>}</div></details>
    {snapshotError && <p role="alert">{snapshotError}</p>}
    <div className="scene-search">
      <div className="scene-search-bar">
        <div className="scene-query"><Search size={18} aria-hidden="true"/>
          <input type="search" aria-label="Tìm mã cảnh" maxLength={500} placeholder="Tìm mã, nhóm hoặc mô tả cảnh…" value={query}
            onChange={e=>{setQuery(e.target.value);setAnswer(undefined);}}/>
        </div>
        <button className="primary" disabled={!query.trim()||searching||!candidates.length||!!result?.codes} onClick={searchAI}>
          <Sparkles size={16}/>{searching?"Đang tìm…":"Tìm bằng AI"}
        </button>
      </div>
      <div className="scene-filters">
        {[["all","Tất cả"],["event","Sự kiện"],["tour","Tour"]].map(([id,label])=>
          <button key={id} aria-pressed={scope===id} onClick={()=>{setScope(id);setAnswer(undefined);}}>{label}</button>)}
        <span role="status">{result?.codes?"AI gợi ý ":""}{visible.length} mã cảnh</span>
        {result?.codes && <button onClick={()=>setAnswer(undefined)}>Về tìm thường</button>}
      </div>
      <small>Gõ để tìm trên máy, có thể bỏ dấu. Nút AI gửi câu tìm và tiêu chí cảnh tới OpenAI, có thể phát sinh phí.</small>
      {result?.error && <p role="alert">{result.error} Vẫn hiển thị kết quả tìm trên máy.</p>}
      {!visible.length && !searching && <p>Không tìm thấy mã phù hợp. Thử cụm từ khác hoặc đổi bộ lọc.</p>}
    </div>
    <div className="scene-flow"><div className="scene-cards">
      {visible.map(i=>{const row=rows[i];return <article className="scene-code-card" key={ids[i]} aria-label={row.code || "Mã mới"}>
        {header(row,i,true)}
        <button className="scene-card-open" aria-haspopup="dialog" onClick={()=>{setMessage("");setOpenMedia(ids[i]);}}>
          <b>Hành động / hình ảnh AI cần tìm</b><span>{row.include || "Thêm mô tả…"}</span>
          <b>Điều kiện loại trừ</b><span>{row.exclude || "Chưa có điều kiện loại trừ"}</span>
          <span className="library-media"><Film size={16}/>Xem thư viện · {row.code}</span>
        </button>
      </article>;})}
    </div></div>
    {active>=0 && <SceneDialog close={()=>setOpenMedia("")}>
      <div className="scene-modal-head"><h2 id="scene-title">Thư viện footage · {row.code} · {row.group}</h2>
        <button aria-label="Đóng thư viện cảnh" onClick={()=>setOpenMedia("")}><X size={20}/></button></div>
      <div className="scene-dialog-body">
        <div className="scene-info">
          <h3>Thông tin phân cảnh</h3>
          {header(row,active,false)}
          {(["include","exclude"] as const).map(k=><label key={k}>
            {k==="include"?"Hành động / hình ảnh AI cần tìm":"Điều kiện loại trừ"}
            <textarea rows={5} value={row[k]} onChange={e=>patch(active,{[k]:e.target.value})}/>
          </label>)}
        </div>
        <FootagePanel row={row} pool={pool} shots={(snapshot?.shots ?? []).filter(s=>s.semantic?.tags.some(t=>t.trim().toUpperCase()===row.code.trim().toUpperCase()))}
          attach={asset=>setRows(current=>current.map((r,j)=>active===j && !r.footage?.some(f=>f.path===asset.path)?{...r,footage:[...(r.footage ?? []),asset]}:r))}
          remove={path=>patch(active,{footage:row.footage?.filter(f=>f.path!==path)})}/>
      </div>
      <div className="scene-modal-foot"><span role="status">{message || "Các chỉnh sửa được giữ khi đóng. Lưu thư viện để áp dụng cho mọi video."}</span>
        <button className="primary" onClick={persist}>Lưu thư viện</button></div>
    </SceneDialog>}
    <div className="missing-footage-actions"><button className="secondary" onClick={()=>{setScope("all");setQuery("");setAnswer(undefined);setIds([...ids,crypto.randomUUID()]);setRows([...rows,{code:"",group:groups[0] || "",include:"",exclude:""}]);}}>Thêm mã</button>
    <button className="primary" onClick={persist}>Lưu thư viện</button></div></fieldset>{message && <p role="status">{message}</p>}</section>;
}
export function ScenePlan({rows,library,change}:{rows:PlanRow[];library:SceneDefinition[];change:(rows:PlanRow[])=>void}) {
  const changeRow = (i:number, patch:Partial<PlanRow>) => change(rows.map((row,j)=>j===i?{...row,...patch}:row));
  return <section><h2>Kế hoạch phân đoạn</h2><p>Mỗi dòng là một phân đoạn của video này. Dùng → cho cảnh nối tiếp, / cho các mã thay thế. Ví dụ sự kiện SC05 → SC04 → SC08 / SC07. Tour TR01 → TR09 → TR12.</p>
  {rows.map((row,i)=><div className="plan-row" key={i}><strong>Phân đoạn {i+1}{row.seconds > 0 && rows.slice(0,i).every(r=>r.seconds > 0) && ` · ${Number(rows.slice(0,i).reduce((t,r)=>t+r.seconds,0).toFixed(2))}–${Number(rows.slice(0,i+1).reduce((t,r)=>t+r.seconds,0).toFixed(2))}s`}</strong><div className="two-cols">
    <label>Tên phân đoạn<input value={row.name} maxLength={200} onChange={e=>changeRow(i,{name:e.target.value})}/></label>
    <label>Thời lượng dự kiến (giây, 0 để tự chia)<input type="number" min={0} max={600} step={0.1} value={row.seconds} onChange={e=>changeRow(i,{seconds:Number(e.target.value)})}/></label>
    <label>Mã cảnh theo thứ tự<input value={row.codes} maxLength={500} onChange={e=>changeRow(i,{codes:e.target.value})}/></label>
    <label>Thêm mã từ thư viện<select value="" onChange={e=>changeRow(i,{codes:row.codes.trim()?row.codes.trim()+" → "+e.target.value:e.target.value})}><option value="">Chọn mã…</option>{library.map(r=><option key={r.code} value={r.code}>{r.code} – {r.group}</option>)}</select></label></div>
    <label>Hình ảnh / nguồn đề xuất<textarea rows={2} value={row.visuals} maxLength={2000} onChange={e=>changeRow(i,{visuals:e.target.value})}/></label>
    <label>Text on-screen<textarea rows={2} value={row.onScreen || ""} maxLength={2000} onChange={e=>changeRow(i,{onScreen:e.target.value})}/></label>
    <label>Lời đọc của phân đoạn<textarea rows={2} value={row.voice} maxLength={4000} onChange={e=>changeRow(i,{voice:e.target.value})}/></label>
    <button className="secondary" onClick={()=>change(rows.filter((_,j)=>i!==j))}>Xóa phân đoạn</button></div>)}
    <button className="secondary" onClick={()=>change([...rows,{name:"",codes:"",voice:"",visuals:"",seconds:0}])}>Thêm phân đoạn</button></section>;
}


