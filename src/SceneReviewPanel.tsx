import React, {useState} from "react";
import type {Project,StudioApi} from "../shared/types";
import {sceneAngles,type ReviewProposal} from "../shared/scene-review";
import {ScenePreview} from "./ScenePreview";

const effects = { cut:"Cắt thẳng", fade:"Qua đen", dissolve:"Hòa hình", zoom:"Zoom nhẹ" };
const sizes = {normal:"Cỡ chuẩn",small:"Chữ nhỏ",auto:"Tự thu nhỏ khi dài"};

export function SceneReviewPanel({project,api,busy,run,apply,exportVideo}:{
  project:Project;api?:StudioApi;busy:boolean;run:(task:()=>Promise<void>)=>Promise<void>;
  apply:(next:Project)=>void;exportVideo:()=>void;
}) {
  const [sceneId,setSceneId]=useState(project.beats[0]?.id ?? "");
  const [request,setRequest]=useState("");
  const [proposal,setProposal]=useState<ReviewProposal>();
  const [applied,setApplied]=useState(false);
  const [preview,setPreview]=useState(0);
  const scene=project.beats.find(beat=>beat.id===sceneId);
  const angles=scene ? proposal?.review?.angles ?? sceneAngles(scene) : [];
  const angle=angles[Math.min(preview,angles.length-1)];
  const asset=project.assets.find(item=>item.id===angle?.assetId);
  function choose(id:string){
    setSceneId(id);setRequest("");setProposal(undefined);setApplied(false);setPreview(0);
  }
  return <section className="card scene-review-panel">
    <div className="section-heading"><div>
      <h2>Nhận xét bản dựng</h2>
      <p>Chọn một cảnh để đề xuất thay đổi góc quay, chuyển cảnh hoặc cỡ chữ.</p>
    </div></div>
    {!project.beats.length ? <p>Hãy dựng kịch bản trước để có phân cảnh nhận xét.</p> : <>
      <label>Phân cảnh cần sửa
        <select value={sceneId} disabled={busy} onChange={event=>choose(event.target.value)}>
          <option value="" disabled>Chọn phân cảnh</option>
          {project.beats.map((beat,index)=><option key={beat.id} value={beat.id}>
            Cảnh {index+1} · {beat.planSegment || beat.voice.trim().slice(0,65) || `${beat.durationMs/1000}s`}
          </option>)}
        </select>
      </label>
      {scene && <>
        <div className="export-actions">
          {angles.map((item,index)=><button type="button" className="secondary" aria-pressed={preview===index}
            key={index} onClick={()=>setPreview(index)}>
            Góc {index+1} · {project.assets.find(a=>a.id===item.assetId)?.name ?? "Chưa có hình"} · {item.durationMs/1000}s
          </button>)}
        </div>
        {asset && angle && <ScenePreview key={`${asset.id}:${angle.sourceInMs}:${angle.durationMs}`} asset={asset}
          start={angle.sourceInMs} duration={angle.durationMs} ratio={project.ratio} fill={project.backgroundFill}/>}
        <label>Nhận xét cho cảnh này
          <textarea rows={3} maxLength={2000} value={request} disabled={busy}
            onChange={event=>{setRequest(event.target.value);setProposal(undefined);setApplied(false);}}
            placeholder="Ví dụ: Cắt thành 3 góc quay, hòa hình nhẹ và tự thu nhỏ phụ đề khi dài."/>
        </label>
        <div className="export-actions">
          <button type="button" className="primary" disabled={busy || !api || !request.trim()} onClick={()=>void run(async()=>{
            setApplied(false);setProposal(undefined);setPreview(0);
            setProposal(await api!.proposeSceneReview(project,scene.id,request));
          })}>Gửi nhận xét</button>
          <button type="button" className="secondary" disabled={busy || !api} onClick={exportVideo}>Xuất lại bản dựng</button>
        </div>
        {proposal && <div className="info-note" role="status" style={{display:"block"}}>
          <p>{proposal.reply}</p>
          {proposal.review?.transition && <p>Chuyển cảnh trong cảnh này · {effects[proposal.review.transition]}</p>}
          {proposal.review?.titleSize && <p>Tiêu đề · {sizes[proposal.review.titleSize]}</p>}
          {proposal.review?.subtitleSize && <p>Phụ đề · {sizes[proposal.review.subtitleSize]}</p>}
          {proposal.review && <button type="button" className="primary" disabled={busy || applied} onClick={()=>void run(async()=>{
            const next=await api!.applySceneReview(project,scene.id,proposal.id);
            apply(next);setApplied(true);
          })}>{applied?"Đã áp dụng":"Áp dụng cho cảnh này"}</button>}
        </div>}
      </>}
    </>}
  </section>;
}
