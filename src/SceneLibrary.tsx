import React, {useState} from "react";
import {librarySchema, type PlanRow, type SceneDefinition} from "../shared/scene-library";

const fields = [["code","Mã cảnh"],["group","Nhóm phân cảnh"],["include","Hành động / hình ảnh AI cần tìm"],["exclude","Điều kiện loại trừ"]] as const;

export function SceneLibrary({library, save}:{library:SceneDefinition[];save:(rows:SceneDefinition[])=>Promise<void>}) {
  const [rows,setRows] = useState(library);
  const [message,setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  async function persist() {
    const parsed = librarySchema.safeParse(rows);
    if (!parsed.success) { const issue = parsed.error.issues[0]; setMessage((typeof issue.path[0] === "number" ? "Dòng " + (issue.path[0]+1) + ": " : "") + issue.message); return; }
    setSaving(true);
    try { await save(parsed.data); setRows(parsed.data); setMessage("Đã lưu thư viện dùng chung."); }
    catch(e) { setMessage((e as Error).message); }
    finally { setSaving(false); }
  }
  return <section className="card"><h2>Thư viện mã cảnh</h2><p>Dùng chung cho tất cả video trên máy này. Sau khi sửa tiêu chí, phân tích lại footage để cập nhật nhãn.</p>
    <fieldset disabled={saving}><div className="scene-table-scroll"><table className="scene-library-table"><thead><tr>{fields.map(([k,label])=><th key={k}>{label}</th>)}<th></th></tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{fields.map(([k,label])=><td key={k}><textarea aria-label={label+" dòng "+(i+1)} rows={k==="code"?1:3} value={row[k]} onChange={e=>{setMessage("");setRows(rows.map((r,j)=>j===i?{...r,[k]:e.target.value}:r));}} /></td>)}<td><button className="secondary" onClick={()=>{setMessage("");setRows(rows.filter((_,j)=>i!==j));}}>Xóa</button></td></tr>)}</tbody></table></div>
    <div className="missing-footage-actions"><button className="secondary" onClick={()=>{setMessage("");setRows([...rows,{code:"",group:"",include:"",exclude:""}]);}}>Thêm mã</button>
    <button className="primary" onClick={persist}>Lưu thư viện</button></div></fieldset>{message && <p role="status">{message}</p>}</section>;
}

export function ScenePlan({rows,library,change}:{rows:PlanRow[];library:SceneDefinition[];change:(rows:PlanRow[])=>void}) {
  const changeRow = (i:number, patch:Partial<PlanRow>) => change(rows.map((row,j)=>j===i?{...row,...patch}:row));
  return <section><h2>Kế hoạch phân đoạn</h2><p>Mỗi dòng là một phân đoạn của video này. Dùng → cho cảnh nối tiếp, / cho các mã thay thế. Ví dụ SC05 → SC04 → SC08 / SC07.</p>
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
