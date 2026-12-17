import {usesTour} from "../shared/scene-library";
import { ScenePreview } from "./ScenePreview";
import React, { useEffect, useState } from "react";
import type { Asset, Beat, Project, StudioApi } from "../shared/types";
import { usableForScript, type Shot } from "../shared/analyzer";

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
  const [ipError, setIpError] = useState("");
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
    const words = new Set(description.toLocaleLowerCase("vi").match(/[\p{L}\p{N}]+/gu));
    return shots.flatMap(s => {
      const asset = byPath.get(s.file);
      if (!asset || (filterId && filterId !== asset.id) || s.status !== "complete" || !s.semantic || groups.has(s.sceneId || s.hash)) return [];
      if (asset.kind === "video" && Math.min(s.endMs, asset.durationMs) - s.startMs < beat.durationMs) return [];
      const tags = s.semantic.tags.map(t => t.trim().toUpperCase());
      if (beat.sceneCodes?.length && !beat.sceneCodes.some(code => tags.includes(code.toUpperCase()))) return [];
      const text = [s.semantic.description, ...s.semantic.actions, ...s.semantic.tags].join(" ").toLocaleLowerCase("vi");
      const score = [...words].filter(w => w.length > 2 && text.includes(w)).length;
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

  const search = (filterId: string, retryOnline = false, allowNewFile = false) => run(async () => {
    if (!api) return;
    setOpen(true);
    setSearching(true);
    setStatus("Đang tìm thêm một đoạn phù hợp…");
    let blocked = retryOnline ? "" : ipError;
    if (retryOnline) setIpError("");
    const checked = new Set(Object.keys(reviews));
    try {
      const findNext = async (snapshot: Awaited<ReturnType<StudioApi["analyzerSnapshot"]>>) => {
        setShots(snapshot.shots);
        const currentHash = currentAsset && (snapshot.files.find(f => f.file === currentAsset.path)?.hash ||
          currentAsset.thumbnail?.match(/(?:^|[\\/])([a-f0-9]{64})\.jpg$/i)?.[1]);
        const excluded = snapshot.shots.filter(s => matchIds.includes(s.id) ||
          (currentAsset && (s.file === currentAsset.path || s.hash === currentHash) &&
            (currentAsset.kind === "image" || (s.startMs < beat.sourceInMs + beat.durationMs && s.endMs > beat.sourceInMs))));
        for (const item of rank(snapshot.shots, filterId)) {
          if (checked.has(item.shot.id) || excluded.some(s => sameSegment(s,item.shot))) continue;
          setStatus(`Đang đối chiếu hình với mô tả cảnh · ${item.asset.name}`);
          if (!blocked) {
            try {
              const review = await api.reviewSceneShot(project,beat.id,item.shot.id);
              checked.add(item.shot.id);
              setReviews(prev => ({...prev,[item.shot.id]:review}));
              if (!review.matches) continue;
            } catch (error) {
              const message = (error as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
              if (!message.includes("ip_not_authorized")) throw error;
              blocked = message;
              setIpError(message);
            }
          }
          if (blocked && !beat.sceneCodes?.length && !item.score) continue;
          setMatchIds(prev => prev.includes(item.shot.id) ? prev : [...prev,item.shot.id]);
          setSelectedId(item.shot.id);
          setStatus(blocked ? "Đã thêm một gợi ý từ kết quả phân tích đã lưu. Hãy xem trước để chọn." : "Đã thêm một đoạn phù hợp vào danh sách.");
          return true;
        }
        return false;
      };
      const cache = await api.analyzerSnapshot(guide,usesTour(project));
      if (await findNext(cache)) return;
      if (blocked) {
        setStatus("Đã hết gợi ý đáp ứng tiêu chí trong dữ liệu đã lưu. Phân tích footage mới cần kết nối OpenAI.");
        return;
      }
      if (allowNewFile && fileId && filterId === fileId) {
        if (await findNext(await api.analyzeSceneFile(project,fileId))) return;
      }
      setStatus("Chưa tìm thêm được đoạn khác đáp ứng mô tả, mã cảnh và thời lượng.");
    } catch (e) {
      const message = (e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
      if (message.includes("ip_not_authorized")) {
        setIpError(message);
        setStatus("Chưa tìm thêm được đoạn từ dữ liệu đã lưu.");
      } else setStatus(message);
    } finally { setSearching(false); }
  });
  function changeSegment() {
    const index = resultList.findIndex(c => c.shot.id === selected?.shot.id);
    if (index >= 0 && index + 1 < resultList.length) {
      setSelectedId(resultList[index+1].shot.id);
      setOpen(true);
    } else void search("");
  }
  return <div className="footage-picker-content">
    <button type="button" className="secondary" onClick={() => search("")}>Phân tích kỹ và tìm footage (dùng API)</button>
    <button type="button" className="secondary" onClick={changeSegment}>Đổi đoạn khác{resultList.findIndex(c=>c.shot.id===selected?.shot.id)+1>=resultList.length?" (dùng API)":""}</button>
    {status && <p role="status">{status}</p>}
    {ipError && <div role="status">{ipError} <button type="button" className="secondary" onClick={() => search(fileId, true)}>Thử lại với OpenAI</button></div>}
    {open && <>
      <label>Giới hạn tìm kiếm vào một file
        <select value={fileId} onChange={e => setFileId(e.target.value)}>
          <option value="">Tất cả footage của dự án</option>
          {assets.map(a => <option key={a.id} value={a.id} title={a.path}>{a.name}</option>)}
        </select>
      </label>
      {fileId && <button className="secondary" onClick={() => search(fileId, false, true)}>Phân tích thêm file đã chọn (dùng API)</button>}
      {resultList.length > 0 && <>
        <strong>Đoạn gợi ý ({resultList.length})</strong>
        <ul aria-label="Danh sách đoạn phù hợp">{resultList.map(({shot,asset}) =>
          <li key={shot.id}><button type="button" className="secondary" aria-pressed={selected?.shot.id === shot.id}
            onClick={() => setSelectedId(shot.id)}>{asset.name} · {(shot.startMs/1000).toFixed(2)}–{((shot.startMs+beat.durationMs)/1000).toFixed(2)}s · {reviews[shot.id]?.matches ? "AI đã đối chiếu" : "Cần xem lại"}</button></li>
        )}</ul>
      </>}
      {selected && <>
        <p>{reviews[selected.shot.id]?.reason || selected.shot.semantic?.description}</p>
        <ScenePreview asset={selected.asset} start={selected.shot.startMs} duration={beat.durationMs} ratio={project.ratio} fill={project.backgroundFill} />
        <button className="secondary" onClick={() => onAssign(selected.asset,selected.shot.startMs)}>Dùng đoạn này cho cảnh</button>
      </>}
    </>}
  </div>;
}
