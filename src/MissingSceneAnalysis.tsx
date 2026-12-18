import {visualSearch} from "../shared/visual-search";
import {usesTour} from "../shared/scene-library";
import { ScenePreview } from "./ScenePreview";
import React, { useEffect, useState } from "react";
import type { Asset, Beat, Project, StudioApi } from "../shared/types";
import { projectShots,usableForScript, type Shot } from "../shared/analyzer";

export function MissingSceneAnalysis({ api, project, beat, run, onAssign }: {
  api?: StudioApi; project: Project; beat: Beat;
  run: (fn: () => Promise<void>) => Promise<void>;
  onAssign: (asset: Asset, startMs: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const [fileId, setFileId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [status, setStatus] = useState("");
  const [reviews, setReviews] = useState<Record<string, {matches:boolean; reason:string}>>({});
  const [matchIds, setMatchIds] = useState<string[]>([]);

  const [searching, setSearching] = useState(false);
  const description = beat.sceneDescription || beat.placeholderFor?.suggestedFootage || beat.missingFootage?.suggestedFootage || beat.voice;
  useEffect(() => {
    setReviews({});
    setMatchIds([]);
    setSelectedId("");
    setStatus("");
  }, [description, beat.durationMs, beat.sceneCodes?.join("/"), project.id]);
  useEffect(() => {
    if (searching) return api?.onProgress(p => { if (p.stage === "analyze") setStatus(p.message); });
  }, [api, searching]);
  const assets = project.assets.filter(a => !a.error && !a.placeholder);
  const byPath = new Map(assets.map(a => [a.path, a]));
  function rank(shots: Shot[], filterId: string) {
    const used = project.avoidRepeatedShots === false ? [] : project.beats.filter(b => b.id !== beat.id && b.assetId && !b.missingFootage);
    const overlaps = (start: number, end: number, b: Beat) => start < b.sourceInMs + b.durationMs && end > b.sourceInMs;
    const groups = new Set(shots.filter(s => used.some(b => {
      const a = byPath.get(s.file);
      return a?.id === b.assetId && (a.kind === "image" || overlaps(s.startMs, s.endMs, b));
    })).map(s => s.sceneId || s.hash));
    const relevance=visualSearch(description,beat.sceneCodes);
    return shots.flatMap(s => {
      const asset = byPath.get(s.file);
      if (!asset || (filterId && filterId !== asset.id) || s.status !== "complete" || !s.semantic || groups.has(s.sceneId || s.hash)) return [];
      if (asset.kind === "video" && Math.min(s.endMs, asset.durationMs) - s.startMs < beat.durationMs) return [];
      const score=relevance(s,true);
      if(!score)return [];
      return [{ shot: s, asset, score }];
    }).sort((a,b) => b.score - a.score || Number(usableForScript(b.shot)) - Number(usableForScript(a.shot)));
  }
  const ranked = rank(shots, "");
  const resultList = matchIds.flatMap(id => ranked.find(c => c.shot.id === id) || []);
  const selected = resultList.find(c => c.shot.id === selectedId) || resultList[0];
  const currentAsset = project.assets.find(a => a.id === beat.assetId && !a.placeholder);
  const guide = project.scenePlan?.length ? undefined : project.sceneGuide;
  function sameSegment(a: Shot, b: Shot) {
    return a.hash === b.hash && ((!!a.sceneId && a.sceneId === b.sceneId) ||
      (a.startMs < b.endMs && a.endMs > b.startMs));
  }

  const search = (filterId: string, allowNewFile = false) => run(async () => {
    if (!api) return;
    setOpen(true);
    setSearching(true);
    setStatus("Đang tìm thêm một đoạn phù hợp…");
    try {
      const findNext = async (snapshot: Awaited<ReturnType<StudioApi["analyzerSnapshot"]>>) => {
        const local=projectShots(assets,snapshot.shots);
        setShots(local);
        const currentHash = currentAsset && (snapshot.files.find(f => f.file === currentAsset.path)?.hash ||
          currentAsset.thumbnail?.match(/(?:^|[\\/])([a-f0-9]{64})\.jpg$/i)?.[1]);
        const excluded = local.filter(s => matchIds.includes(s.id) ||
          (currentAsset && (s.file === currentAsset.path || s.hash === currentHash) &&
            (currentAsset.kind === "image" || (s.startMs < beat.sourceInMs + beat.durationMs && s.endMs > beat.sourceInMs))));
        for (const item of rank(local, filterId)) {
          if (excluded.some(s => sameSegment(s,item.shot))) continue;
          if (!beat.sceneCodes?.length && !item.score) continue;
          const eligible=await api.reviewSceneShot(project,beat.id,item.shot.id,false);
          if(!eligible.matches)continue;
          setMatchIds(prev => prev.includes(item.shot.id) ? prev : [...prev,item.shot.id]);
          setSelectedId(item.shot.id);
          setStatus("Đã thêm một đoạn từ kho trên máy. Không gửi hình lên OpenAI.");
          return true;
        }
        return false;
      };
      const cache = await api.analyzerSnapshot(guide,usesTour(project));
      if (await findNext(cache)) return;
      if (allowNewFile && fileId && filterId === fileId) {
        if (await findNext(await api.analyzeSceneFile(project,fileId))) return;
      }
      setStatus("Chưa có đoạn đơn phù hợp đủ dài. Dùng Tìm và điền footage để ghép nhiều đoạn ngắn.");
    } catch (e) {
      const message = (e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
      setStatus(message);
    } finally { setSearching(false); }
  });
  function changeSegment() {
    const index = resultList.findIndex(c => c.shot.id === selected?.shot.id);
    if (index >= 0 && index + 1 < resultList.length) {
      setSelectedId(resultList[index+1].shot.id);
      setOpen(true);
    } else void search(fileId);
  }
  return <div className="footage-picker-content">
    <button type="button" className="secondary" onClick={() => search(fileId)}>Tìm một đoạn đủ dài</button>
    <button type="button" className="secondary" onClick={changeSegment}>Đổi đoạn khác</button>
    {status && <p role="status">{status}</p>}
    {open && <>
      <label>Giới hạn tìm kiếm vào một file
        <select value={fileId} onChange={e => setFileId(e.target.value)}>
          <option value="">Tất cả footage của dự án</option>
          {assets.map(a => <option key={a.id} value={a.id} title={a.path}>{a.name}</option>)}
        </select>
      </label>
      {fileId && <button className="secondary" onClick={() => search(fileId, true)}>Phân tích phần chưa lưu (dùng API)</button>}
      {resultList.length > 0 && <>
        <strong>Đoạn gợi ý ({resultList.length})</strong>
        <ul aria-label="Danh sách đoạn phù hợp">{resultList.map(({shot,asset}) =>
          <li key={shot.id}><button type="button" className="secondary" aria-pressed={selected?.shot.id === shot.id}
            onClick={() => setSelectedId(shot.id)}>{asset.name} · {(shot.startMs/1000).toFixed(2)}–{((shot.startMs+beat.durationMs)/1000).toFixed(2)}s · {reviews[shot.id] ? (reviews[shot.id].matches?"AI đã đối chiếu":"AI thấy chưa khớp") : "Từ kho"}</button></li>
        )}</ul>
      </>}
      {selected && <>
        <p>{reviews[selected.shot.id]?.reason || selected.shot.semantic?.description}</p>
        <ScenePreview asset={selected.asset} start={selected.shot.startMs} duration={beat.durationMs} ratio={project.ratio} fill={project.backgroundFill} />
        {!reviews[selected.shot.id] && <button className="secondary" onClick={()=>run(async()=>{
          if(!api)return;
          const review=await api.reviewSceneShot(project,beat.id,selected.shot.id,true);
          setReviews(prev=>({...prev,[selected.shot.id]:review}));
          setStatus(review.matches?"AI xác nhận phù hợp.":"AI thấy đoạn này chưa khớp.");
        })}>Đối chiếu riêng đoạn này với AI (dùng API)</button>}
        <button className="secondary" onClick={() => onAssign(selected.asset,selected.shot.startMs)}>Dùng đoạn này cho cảnh</button>
      </>}
    </>}
  </div>;
}
