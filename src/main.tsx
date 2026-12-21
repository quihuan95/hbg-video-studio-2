import {AppUpdates} from "./AppUpdates";
import {editNarration,narrationGroups,removePicture} from "../shared/narration";
import {publication} from "../shared/publication";
import {projectOnly} from "../shared/project-sources";
import {ProjectSources} from "./ProjectSources";
import {addSources} from "../shared/project-sources";
import {defaultReuse} from "../shared/types";
﻿import { PlanChatPanel } from "./PlanChat";
import { StockView, ReuseRules } from "./StockView";
import { SceneLibrary, ScenePlan } from "./SceneLibrary";
import { groupsFrom, defaultLibrary } from "../shared/scene-library";
import { ScenePreview } from "./ScenePreview";
import {bridges,builtins,musicFor,type AudioItem} from "../shared/mix";
import {wantsFootage} from "../shared/plan-intent";
import {usesTour} from "../shared/scene-library";
import {hasSound,soundPlan} from "../shared/soundtrack";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Download,
  Film,
  FolderOpen,
  Languages,
  LayoutDashboard,
  LoaderCircle,
  MonitorPlay,
  MoreHorizontal,
  Plus,
  Save,
  Settings2,
  Search,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  createProject,
  voiceSignature,
  type Project,
  type Asset,
  type StudioApi,
  type SettingsStatus,
  type Progress,
} from "../shared/types";
import "./styles.css";
import { optionsSchema } from "../shared/analyzer";
import { FootageAnalyzer } from "./FootageAnalyzer";
import { MissingSceneAnalysis } from "./MissingSceneAnalysis";
import { FootagePicker } from "./FootagePicker";
import { sceneDescription } from "../shared/scene-description";
declare global {
  interface Window {
    studio?: StudioApi;
  }
}
const api = window.studio;
const media = (p?: string) =>
  p ? `hbg-media://local/${encodeURIComponent(p)}` : undefined;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const basename = (p?: string) => p?.split(/[\\/]/).pop();
const tabs = ["Thiết lập", "Footage", "Kịch bản", "Xuất video"];

import { withBrand } from "../shared/video";

function PublishPanel({p,edit}:{p:Project;edit:(patch:Partial<Project>)=>void}){
  const {title,description}=publication(p);
  const [image,setImage]=useState("");
  const [message,setMessage]=useState("");
  useEffect(()=>{
    let current=true;
    setImage("");setMessage("Đang chọn khung hình…");
    const id=setTimeout(()=>api?.previewCover(p).then(file=>{
      if(current)setImage(file);
    }).catch(error=>{if(current)setMessage((error as Error).message);}),450);
    return ()=>{current=false;clearTimeout(id);};
  },[p.id,p.ratio,p.beats,p.assets,title]);
  return <section className="publish-panel">
    <div className="cover-preview">{image?<img alt="Ảnh bìa video" src={media(image)}/>:message}</div>
    <div className="post-fields">
      <div><h3>Ảnh bìa và nội dung đăng</h3>
        <button type="button" className="secondary" disabled={p.postTitle===undefined&&p.postDescription===undefined}
          onClick={()=>edit({postTitle:undefined,postDescription:undefined})}>Dùng bản tự động</button></div>
      <label>Tiêu đề<input value={title} maxLength={160} onChange={e=>edit({postTitle:e.target.value})}/></label>
      <label>Mô tả<textarea rows={5} value={description} maxLength={5000} onChange={e=>edit({postDescription:e.target.value})}/></label>
      <small>Ảnh JPG và nội dung TXT được lưu cạnh MP4 hoặc trong thư mục draft CapCut.</small>
    </div>
  </section>;
}

function AudioLibrary({p,update,back}:{p:Project;update:(patch:Partial<Project>)=>void;back:()=>void}){
  const [items,setItems]=useState<AudioItem[]>([]);
  const [kind,setKind]=useState<AudioItem["kind"]>("music");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function refresh(add?:AudioItem["kind"]){
    setLoading(true);setError("");
    try{setItems(await api!.libraryAudio(add));}
    catch(e){setError(String(e));}
    finally{setLoading(false);}
  }
  useEffect(()=>{void refresh();},[]);
  const selected=kind==="music"?p.musicChoice:p.sfxChoice;
  function choose(item?:AudioItem){
    const value=item?{...item,url:undefined}:undefined;
    update(kind==="music"?{musicChoice:value,soundEnabled:true}:{sfxChoice:value,soundEnabled:true});
  }
  return <section className="card audio-library">
    <div className="section-heading"><div className="section-icon"><AudioLines/></div>
      <div><h2>Thư viện âm thanh</h2><p>Chọn cho {p.title||"dự án hiện tại"}. File bạn thêm được lưu trên máy để dùng cho các video sau.</p></div>
      <button className="secondary" onClick={back}>Về bản dựng</button>
    </div>
    <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
      <button className={kind==="music"?"primary":"secondary"} onClick={()=>setKind("music")}>Nhạc nền</button>
      <button className={kind==="sfx"?"primary":"secondary"} onClick={()=>setKind("sfx")}>Hiệu ứng âm thanh</button>
      <button className="secondary" disabled={loading} onClick={()=>refresh(kind)}>{loading?"Đang đọc…":kind==="music"?"+ Thêm nhạc":"+ Thêm SFX"}</button>
      <button className="secondary" onClick={()=>choose()}>{selected?"Đặt lại tự động":"✓ Tự động"}</button>
    </div>
    <p>{kind==="music"?"Nhập tối đa 10 phút đầu. BPM của nhạc nhập là ước tính.":"Nhập tối đa 10 giây đầu. Mỗi lần chuyển cảnh dùng tối đa 2,5 giây của âm thanh đã chọn."}</p>
    {error&&<div role="alert">{error}</div>}
    <div className="audio-grid">
      {[...items,...builtins].filter(a=>a.kind===kind).map(a=>{
        const active=a.file===selected?.file;
        return <div key={a.file} className="info-note" style={{display:"grid",gap:12,margin:0,outline:active?"2px solid #3158a4":undefined}}>
          <strong style={{overflowWrap:"anywhere"}}>{a.name} · {a.bpm?a.bpm+" BPM":a.duration/1000+"s"}</strong>
          <audio controls preload="none" style={{width:"100%"}} src={a.url?media(a.url):"./audio/"+a.file}
            onPlay={e=>{const player=e.currentTarget;document.querySelectorAll("audio").forEach(other=>{if(other!==player)other.pause();});}}/>
          <button className={active?"primary":"secondary"} aria-pressed={active} onClick={()=>choose(a)}>{active?"✓ Đã chọn":kind==="music"?"Dùng làm nhạc nền":"Dùng khi chuyển cảnh"}</button>
        </div>;
      })}
    </div>
  </section>;
}

function SoundPanel({p,busy,toggle}:{p:Project;busy:boolean;toggle:(value:boolean)=>void}){
  const [src,setSrc]=useState("");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [music,...effects]=soundPlan(p);
  async function listen(){
    setLoading(true);
    setError("");
    try{setSrc(await api!.previewSound(p));}
    catch(e){setError(String(e));}
    finally{setLoading(false);}
  }
  return <div className="info-note sound-options">
    <label className="script-switch-row">
      <strong>Nhạc nền và hiệu ứng tự động</strong>
      <span className="script-switch"><input type="checkbox" role="switch" checked={hasSound(p)} disabled={busy||loading} onChange={e=>toggle(e.target.checked)}/><span className="script-switch-track" aria-hidden="true"/></span>
    </label>
    {music && <>
      <span>{musicFor(p).name+(musicFor(p).bpm?" · "+musicFor(p).bpm+" BPM":"")} · {effects.length} hiệu ứng theo kịch bản. Nhạc giảm khi có lời đọc. CapCut tách riêng các track.</span>
      {src?<audio controls autoPlay style={{width:"100%"}} src={media(src)} onError={()=>setError("Không phát được bản nghe thử.")}/>:
        <button type="button" className="secondary" style={{justifySelf:"start"}} disabled={busy||loading} onClick={listen}>{loading?"Đang phối âm…":"Nghe thử nhạc và hiệu ứng"}</button>}
      {error && <span role="alert">{error}</span>}
    </>}
  </div>;
}

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project>(createProject);
  const [brand, setBrand] = useState<Partial<Project>>({});
  const newProject = () => ({ ...createProject(), ...brand, brandApplied: Object.keys(brand).length > 0 });
  const [tab, setTab] = useState(0);
  const [view, setView] = useState<"editor" | "projects" | "stock" | "library" | "audio">("editor");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [capcutPath, setCapcutPath] = useState(() => {
    try { return localStorage.getItem("hbg-capcut-draft-path") || ""; }
    catch { return ""; }
  });
  useEffect(() => {
    try { localStorage.setItem("hbg-capcut-draft-path", capcutPath); } catch { /* Storage may be unavailable. */ }
  }, [capcutPath]);
  const [catalog,setCatalog] = useState({rows: defaultLibrary, groups: groupsFrom(defaultLibrary)});
  const library = catalog.rows;
  const [status, setStatus] = useState<SettingsStatus>();
  const [busy, setBusy] = useState(false);
  const [backendBusy, setBackendBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    const studio = api;
    if (!studio) return;
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refreshActivity() {
      try {
        const active = await studio!.jobActive();
        if (mounted) {
          setBackendBusy(active);
          if (!active) setStopping(false);
        }
      } catch { /* Keep the last known state while IPC reconnects. */ }
      if (mounted) timer = setTimeout(refreshActivity, 750);
    }
    void refreshActivity();
    return () => { mounted = false; clearTimeout(timer); };
  }, []);
  async function stopTask() {
    if (!api || stopping) return;
    setStopping(true);
    try {
      await api.cancel();
      setError(current => /tác vụ khác đang chạy/i.test(current) ? "" : current);
    } catch (e) {
      setStopping(false);
      setError((e as Error).message);
    }
  }
  const [progress, setProgress] = useState<Progress>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!api || busy || (!project.briefDraft && project.projectNotes===undefined && !project.briefDocuments && !project.planChat && !project.assets.length && !project.scenePlan?.length && !project.sceneGuide?.trim() && !project.scriptInput?.trim() && !project.title))
      return;
    const timer = setTimeout(() => {
      api
        .save(project)
        .then(() =>
          setProjects((prev) => [
            project,
            ...prev.filter((p) => p.id !== project.id),
          ]),
        )
        .catch((e) => setError(`Không thể tự lưu dự án: ${e.message}`));
    }, 750);
    return () => clearTimeout(timer);
  }, [project, busy]);
  useEffect(() => {
    if (!api) return;
    const initialId = project.id;
    api.brandDefaults().then(defaults => {
      setBrand(defaults);
      setProject(current => current.id === initialId ? { ...defaults, ...current, brandApplied: Object.keys(defaults).length > 0 } : current);
    }).catch(e => setError(e.message));
    api.sceneCatalog().then(setCatalog).catch(e=>setError(e.message));
    api
      .load()
      .then((p) => {
        setProjects(p);
        if (p[0]) setProject(p[0]);
      })
      .catch((e) => setError(e.message));
    api
      .settings()
      .then(setStatus)
      .catch((e) => setError(e.message));
    return api.onProgress(setProgress);
  }, []);
  async function openSettings() {
    try {
      if (api) setStatus(await api.settings());
      setSettingsOpen(true);
    } catch (e) { setError((e as Error).message); }
  }
  function update(patch: Partial<Project>) {
    setProject((p) => {
      const next = {
        ...p,
        ...patch,
        output: undefined,
        updatedAt: new Date().toISOString(),
      };
      if ("outro" in patch || "ratio" in patch) {
        const outroMs=next.outro ? next.outroDurationMs||0 : 0;
        const proposal=next.planChat?.proposal;
        if (proposal && next.planChat) next.planChat={...next.planChat,proposal:{...proposal,
          ratio:patch.ratio??proposal.ratio,
          duration:(proposal.rows.reduce((ms,r)=>ms+Math.round(r.seconds*1000),0)+outroMs)/1000}};
        if ("outro" in patch) {
          const content=next.beats.length ? next.beats.reduce((ms,b)=>ms+b.durationMs,0) :
            next.scenePlan?.length && next.scenePlan.every(r=>r.seconds>0) ?
              next.scenePlan.reduce((ms,r)=>ms+Math.round(r.seconds*1000),0) : undefined;
          if(content!==undefined)next.duration=(content+outroMs)/1000;
        }
      }
      if (
        patch.beats &&
        p.captionCues &&
        patch.beats.length === p.beats.length &&
        voiceSignature(next) === voiceSignature(p)
      )
        next.captionCues = p.captionCues.map((c, i) => ({
          ...c,
          text: patch.beats![i].caption,
        }));
      return next;
    });
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setProgress(undefined);
    try {
      if (!api)
        throw new Error(
          "Hãy mở ứng dụng bằng npm run dev để sử dụng chức năng desktop.",
        );
      await fn();
    } catch (e) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      setError(
        (e as Error).message.replace(
          /^Error invoking remote method '[^']+': Error: /,
          "",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(p = project) {
    await api!.save(p);
    setProjects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]);
    setNotice("Đã lưu dự án trên máy.");
  }
  async function openEditor(next:Project){
    if(next.id!==project.id){
      const current=projects.find(item=>item.id===project.id);
      if(api && current!==project && (project.briefDraft!==undefined || project.planChat || project.briefDocuments || project.projectNotes!==undefined)){
        setBusy(true);
        try{
          await api.save(project);
          setProjects(list=>[project,...list.filter(item=>item.id!==project.id)]);
        }catch(e){
          setError("Không lưu được dự án hiện tại: "+(e as Error).message);
          return;
        }finally{setBusy(false);}
      }
      setProject(next);
    }
    setView("editor");
    setTab(0);
  }
  const [translating,setTranslating]=useState<number>();
  const groups=narrationGroups(project.beats);
  const speech=groups.flatMap(g=>Array.from({length:g.last-g.i+1},()=>g));
  const spoken=groups.filter(g=>g.voice.trim());
  const untranslated=spoken.filter(g=>!g.caption.trim()).map(g=>g.i);
  const lastRepair=React.useRef("");
  function translate(indices:number[],scene=-1){
    if(!indices.length || busy)return;
    if(indices.some(i=>speech[i].caption.trim()) &&
      !window.confirm(scene<0?"Dịch lại và thay phụ đề hiện có của tất cả cảnh có lời đọc?":"Thay phụ đề hiện có của cảnh này bằng bản dịch mới?"))return;
    void run(async()=>{
      setTranslating(scene);
      try{
        const next=await api!.translateCaptions(project,indices);
        setProject(next);
        setNotice("Đã tạo phụ đề tiếng Anh theo dấu câu và mốc giọng đọc cho "+indices.length+" cảnh.");
      } finally {setTranslating(undefined);}
    });
  }
  useEffect(()=>{
    if(!api || view!=="editor" || busy || backendBusy || settingsOpen || !project.beats.length)return;
    const assets=new Map(project.assets.map(a=>[a.id,a]));
    const repairs=project.beats.flatMap((b,i)=>{
      const asset=assets.get(b.assetId);
      if(!(b.usePlaceholder??project.useFootagePlaceholders))return [];
      if(!asset || asset.error || b.missingFootage || (b.usePlaceholder&&!asset.placeholder) ||
          (asset.placeholder && asset.name!=="Placeholder · Cảnh "+(i+1)))return [b.id];
      return [];
    });
    const key=JSON.stringify([project.id,project.ratio,repairs]);
    if(!repairs.length)lastRepair.current="";
    if(repairs.length && lastRepair.current!==key){
      lastRepair.current=key;
      void run(async()=>{
        const repaired=await api!.preparePlaceholders(project);
        setProject(repaired);
        setNotice(repaired.outputNotice||"Đã cập nhật placeholder.");
      });
      return;
    }
  },[project,view,busy,backendBusy,settingsOpen]);
  function discuss(reference?:string){
    const request=project.briefDraft?.trim();
    if(!request)return;
    void run(async()=>{
      const planChat=await api!.discussPlan(project,request,reference);
      setProject(prev=>prev.id===project.id?{...prev,planChat,briefDraft:""}:prev);
    });
  }
  function useProposal(){
    const proposal=project.planChat?.proposal;
    if(!proposal)return;
    if((project.beats.length || project.scenePlan?.length) && !window.confirm("Thay kế hoạch và cảnh hiện tại bằng đề xuất này? Lời đọc đã tạo và bản dựng hiện tại sẽ được tách khỏi dự án. Các file đã xuất vẫn được giữ."))return;
    void step("applyPlan",{...project,duration:proposal.duration,ratio:proposal.ratio,scenePlan:proposal.rows,
      beats:[],voicePath:undefined,voiceDurationMs:undefined,voiceSignature:undefined,captionCues:undefined,englishSubtitles:undefined,output:undefined,outputNotice:undefined,
      planChat:proposal.picks?project.planChat:{turns:project.planChat!.turns}});
  }
  async function step(action: "analyze" | "applyPlan" | "voice" | "render", input=project) {
    await run(async () => {
      let p = await api![action](input);
      if (action === "voice" && status?.openaiConfigured) {
        setProject(p);
        setProjects(prev=>[p,...prev.filter(x=>x.id!==p.id)]);
        setNotice("Đã lưu voice. Đang tạo phụ đề tiếng Anh theo mốc lời Việt…");
        p = await api!.translateCaptions(p);
      }
      setProject(p);
      setProjects((prev) => [p, ...prev.filter((x) => x.id !== p.id)]);
      if (action === "applyPlan") setTab(2);
      if (action === "render") setTab(3);
      if(action==="applyPlan"){
        const missing=p.beats.filter(b=>b.missingFootage).length;
        const placeholders=p.beats.filter(b=>b.placeholderFor).length;
        setNotice("Đã tạo "+p.beats.length+" cảnh, tìm được footage cho "+(p.beats.length-missing-placeholders)+" cảnh. "+
          (placeholders?placeholders+" cảnh dùng placeholder. ":"")+(missing?"Còn thiếu "+missing+" cảnh.":""));
      } else setNotice(p.outputNotice || "Hoàn tất. Dự án đã được lưu.");
    });
  }
  const [footageRequest, setFootageRequest] = useState<{projectId:string; toCapCut:boolean; missing:number[]}>();
  const [footageLink, setFootageLink] = useState("");
  async function generate(toCapCut = false, source?: "link" | "file" | "folder") {
    await run(async () => {
      let p = project;
      const keep = (next: Project) => {
        p = next;
        setProject(next);
        setProjects(previous=>[next,...previous.filter(item=>item.id!==next.id)]);
      };
      if (source) {
        const imported = source === "link" ? await api!.importFootageLink(footageLink.trim())
          : await api!.importFootage(source === "file");
        if (!imported.length) return;
        const usable = imported.filter(asset=>!asset.error);
        if (!usable.length) throw new Error(imported[0].error || "Không đọc được footage.");
        const next = {...p,...addSources(p,usable)};
        await api!.save(next);
        keep(next);
        setFootageLink("");
      }
      if (!p.beats.length) {
        if (!p.scenePlan?.length && !p.scriptInput?.trim()) {
          if (!p.planChat?.proposal) {
            const brief = p.briefDraft?.trim() || p.title.trim();
            if (!brief) { backToChat(); throw new Error("Nhập brief hoặc lời Việt để bắt đầu dựng video."); }
            setNotice("Đang lên kịch bản…");
            const planChat = await api!.discussPlan(p,brief);
            keep({...p,planChat});
            if (!planChat.proposal) {
              await api!.save(p);
              setTab(0);
              return;
            }
          }
          const proposal = p.planChat!.proposal!;
          p = {...p,scenePlan:proposal.rows,duration:proposal.duration,ratio:proposal.ratio};
        }
        setNotice("Đang xây phân cảnh và tìm footage đã phân tích…");
        keep(await api!.applyPlan(p));
      }
      const missingScenes = (candidate: Project) => candidate.beats.flatMap((beat,i) => {
        const asset = candidate.assets.find(item=>item.id===beat.assetId && !item.error);
        if (asset?.placeholder && (beat.usePlaceholder ?? candidate.useFootagePlaceholders)) return [];
        return !asset || beat.missingFootage ? [i+1] : [];
      });
      if (missingScenes(p).length) {
        keep((await api!.fillMissingScenes(p)).project);
        if (missingScenes(p).length && status?.openaiConfigured && p.assets.some(a=>!a.error&&!a.placeholder)) {
          setNotice("Đang phân tích footage còn thiếu dữ liệu…");
          keep(await api!.analyze(p));
          keep((await api!.fillMissingScenes(p)).project);
        }
        const missing = missingScenes(p);
        if (missing.length) {
          setFootageRequest({projectId:p.id,toCapCut,missing});
          setTab(2);
          return;
        }
      }
      setFootageRequest(undefined);
      if (!p.voicePath || p.voiceSignature !== voiceSignature(p)) {
        setNotice("Đang tạo voice và căn phân cảnh…");
        keep(await api!.voice(p));
      }
      const translated = p.englishSubtitles?.voicePath === p.voicePath ? p.englishSubtitles?.groups : undefined;
      const pending = narrationGroups(p.beats).flatMap((group,index) =>
        group.voice.trim() && !translated?.some(entry=>entry.index===index && entry.voice===group.voice.trim()) ? [group.i] : []);
      if (pending.length && status?.openaiConfigured) {
        setNotice("Đang tạo Engsub theo mốc giọng đọc…");
        keep(await api!.translateCaptions(p,pending));
      }
      if (toCapCut) {
        const folder = await api!.exportCapCut(p);
        setCapcutPath(folder);
        setNotice(`Đã xuất draft CapCut vào ${folder}.`);
        setTab(3);
        return;
      }
      keep(await api!.render(p));
      await save(p);
      setTab(3);
    });
  }
  const validAssets = project.assets.filter((a) => !a.error && !a.placeholder);
  const availableIds = new Set(validAssets.map(a => a.id));
  const [analyzingId,setAnalyzingId]=useState<string>();
  const [counts,setCounts]=useState<ReturnType<typeof import("../shared/analyzer").analysisCounts>>();
  const hasPlan=!!project.scenePlan?.length;
  const tourGuide=usesTour(project);
  const revising=wantsFootage(project.briefDraft||"")||!!project.planChat?.footageMode;
  useEffect(()=>{
    let current=true;
    setCounts(undefined);
    if(tab===0&&view==="editor"&&api?.analysisCounts&&validAssets.length){
      api.analysisCounts(project).then(value=>{if(current)setCounts(value);}).catch(()=>{});
    }
    return ()=>{current=false;};
  },[tab,view,project.id,project.assets,project.sceneGuide,hasPlan,tourGuide,library,analyzingId]);
  const analyzingHere=analyzingId===project.id;
  const analyzeButton=validAssets.length>0 && (analyzingHere
    ? <button type="button" className="stop-task" disabled={stopping} onClick={stopTask}><Square size={13}/>{stopping?"Đang dừng…":"Dừng phân tích"}</button>
    : <button type="button" className="primary analyze-project" disabled={busy||backendBusy}
        onClick={()=>void run(async()=>{
          setAnalyzingId(project.id);
          try {
            const result=await api!.analyzerRun(project,optionsSchema.parse({}));
            setNotice(result.summary||"Đã cập nhật footage.");
          } finally { setAnalyzingId(undefined); }
        })}><Sparkles size={16}/>Phân tích footage</button>);

  function goToFootage(){
    setError("");
    setTab(1);
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function backToChat(){
    setTab(0);
    requestAnimationFrame(()=>{
      const input=document.querySelector<HTMLTextAreaElement>(".brief-request");
      input?.focus({preventScroll:true});
      input?.scrollIntoView({block:"center"});
    });
  }
  const [extraFile, setExtraFile] = useState("");
  async function fillFromCache(analyzeSelected = false,beatId?:string,recut=false) {
    await run(async () => {
      if (!api) return;
      if (analyzeSelected) {
        if (!validAssets.some(a => a.id === extraFile)) throw new Error("Hãy chọn một file để phân tích thêm.");
        await api.analyzeSceneFile(project, extraFile);
      }
      const result = await api.fillMissingScenes(project,beatId,recut);
      setProject(result.project);
      setProjects(prev => [result.project,...prev.filter(p => p.id !== result.project.id)]);
      if(recut){
        setNotice(result.filled?"Đã thêm "+(result.project.beats.length-project.beats.length)+" đoạn hình cho "+result.filled+" câu. Lời đọc và phụ đề được giữ nguyên.":"Không có thêm đoạn phù hợp cho các câu đang dùng một góc quay.");
        return;
      }
      if(beatId){
        const count=result.project.beats.length-project.beats.length+1;
        setNotice(result.filled?"Đã điền cảnh từ "+count+" đoạn đã lưu.":"Chưa đủ đoạn phù hợp trong nguồn được phép dùng. Hãy kiểm tra mô tả và quy tắc dùng lại.");
        return;
      }
      setNotice((result.unavailable?"Bỏ qua "+result.unavailable+" file không truy cập được. ":"")+(result.excluded?"Đã bỏ qua "+result.excluded+" đoạn do quy tắc dùng lại. ":"")+`Đã điền ${result.filled} cảnh từ dữ liệu đã lưu. ${result.missing.length ? "Còn thiếu cảnh " + result.missing.join(", ") + "." : "Đã đủ footage."}`);
    });
  }
  async function applySources(next:Project,affected:number){
    if(!api||busy||backendBusy)throw new Error("Hãy đợi tác vụ hiện tại hoàn tất.");
    setBusy(true);
    setError("");setNotice("");setProgress(undefined);
    try{
      let message="Đã lưu lựa chọn footage cho dự án.";
      const newlyEnabled=next.assets.some(a=>!project.assets.some(prev=>prev.id===a.id));
      if(affected || ((newlyEnabled || (projectOnly(project)&&!projectOnly(next))) &&
          next.beats.some(b=>b.missingFootage||b.placeholderFor))){
        const result=await api.fillMissingScenes(next);
        next=result.project;
        message="Đã tìm lại từ dữ liệu đã lưu và điền "+result.filled+" cảnh. "+
          (result.missing.length?"Còn thiếu cảnh "+result.missing.join(", ")+".":"Đã đủ footage.");
      }
      await save(next);
      setProject(next);
      setExtraFile("");
      setNotice(message);
    }finally{setBusy(false);}
  }
  const missingCount = project.beats.filter(b => b.missingFootage || b.placeholderFor || !availableIds.has(b.assetId)).length;
  const hasVoice =
    project.voicePath && project.voiceSignature === voiceSignature(project);
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            H<span>.</span>
          </span>
          <div>
            THE HBG<span>SHORTS STUDIO</span>
          </div>
        </div>
        <div className="workspace-label">
          WORKSPACE <span>V0.1</span>
        </div>
        <nav>
          <button
            className={view === "projects" ? "active" : ""}
            onClick={() => setView("projects")}
          >
            <LayoutDashboard size={19} />
            Dự án của tôi<span className="nav-count">{projects.length}</span>
          </button>
          <button
            className={view === "editor" ? "active" : ""}
            onClick={() => setView("editor")}
          >
            <Clapperboard size={19} />
            Không gian dựng
          </button>
          <button disabled={busy} className={view==="stock"?"active":""} onClick={()=>setView("stock")}><FolderOpen size={18}/>Kho footage</button>
          <button disabled={busy} className={view==="library"?"active":""} onClick={()=>setView("library")}><Film size={18}/>Thư viện mã cảnh</button>
          <button disabled={busy} className={view==="audio"?"active":""} onClick={()=>setView("audio")}><AudioLines size={18}/>Thư viện âm thanh</button>
        </nav>
        <div className="sidebar-projects">
          <div className="workspace-label">
            GẦN ĐÂY
            <button
              aria-label="Tạo dự án"
              disabled={busy}
              onClick={() => {
                void openEditor(newProject());
              }}
            >
              <Plus size={16} />
            </button>
          </div>
          {projects.slice(0, 4).map((p) => (
            <button
              key={p.id}
              disabled={busy}
              onClick={() => {
                void openEditor(p);
              }}
            >
              <span className="project-dot" />
              {(p.beats.length?publication(p).title:p.title) || p.assets[0]?.name || "Dự án mới"}
            </button>
          ))}
          {!projects.length && <p>Dự án đã lưu sẽ xuất hiện ở đây.</p>}
        </div>
        <div className="sidebar-bottom">
          <div className="local-badge">
            <ShieldCheck size={18} />
            <div>
              Không gian riêng của bạn
              <small>Footage gốc được giữ trên máy</small>
            </div>
          </div>
          <button onClick={openSettings}>
            <Settings2 size={18} />
            Cài đặt ứng dụng
          </button>
          <div className="user">
            <div className="avatar">H</div>
            <div>
              The HBG Official<small>Creative workspace</small>
            </div>
            <span className="online" />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header>
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />
            <span>
              {view === "projects"
                ? "Dự án của tôi"
                : view === "audio" ? "Thư viện âm thanh" : view === "stock" ? "Kho footage" : view === "library" ? "Thư viện mã cảnh" : "Video mới"}
            </span>
          </div>
          <div className="header-right">
            <span className="desktop-pill">
              <span /> Desktop workspace
            </span>
            <button
              className="icon-button"
              aria-label="Cài đặt"
              onClick={openSettings}
            >
              <Settings2 size={19} />
            </button>
          </div>
        </header>
        <main>
          <AppUpdates startup/>
          {view==="audio" ? <AudioLibrary p={project} update={update} back={()=>setView("editor")}/> : view==="stock" ? <StockView project={project} add={assets=>{
            update(addSources(project,assets));
            setView("editor");setTab(0);setNotice("Đã thêm "+assets.length+" file từ kho. Chưa gọi AI.");
          }}/> : view === "library" ? <SceneLibrary key={JSON.stringify(catalog)} catalog={catalog} assets={[...project.assets,...projects.flatMap(p=>p.assets)]} save={async (rows,groups)=>{if (!api) throw new Error("Cần mở ứng dụng desktop."); setCatalog({rows:await api.saveSceneLibrary(rows,groups),groups});}}/> : view === "projects" ? (
            <>
              <div className="page-heading">
                <h1>Dự án của tôi</h1>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    void openEditor(newProject());
                  }}
                >
                  <Plus size={17} />
                  Dự án mới
                </button>
              </div>
              {error && <p className="alert error" role="alert">{error}</p>}
              <div className="project-grid">
                {projects.map((p) => (
                  <article className="project-card" key={p.id}>
                  <button
                    className="project-open"
                    disabled={busy}
                    onClick={() => {
                      void openEditor(p);
                    }}
                  >
                    <div className="project-cover">
                      {p.assets[0]?.thumbnail ? (
                        <img src={media(p.assets[0].thumbnail)} />
                      ) : (
                        <Film size={40} />
                      )}
                      <span>
                        {p.ratio} · {p.duration}s
                      </span>
                    </div>
                    <h3>{(p.beats.length?publication(p).title:p.title) || p.assets[0]?.name || "Dự án mới"}</h3>
                    <p>
                      {p.assets.length} tài nguyên
                    </p>
                  </button>
                  <button className="project-delete" disabled={busy}
                    aria-label={`Xóa dự án ${(p.beats.length?publication(p).title:p.title) || p.assets[0]?.name || "Dự án mới"}`}
                    onClick={() => {
                      const name = (p.beats.length?publication(p).title:p.title) || p.assets[0]?.name || "Dự án mới";
                      if (!window.confirm(`Xóa dự án “${name}” khỏi thư viện? Footage gốc và các bản đã xuất vẫn được giữ trên máy.`)) return;
                      void run(async () => {
                        await api!.deleteProject(p.id);
                        setProjects(prev => prev.filter(item => item.id !== p.id));
                        if (project.id === p.id) { setProject(newProject()); setTab(0); }
                      });
                    }}><Trash2 size={15} /> Xóa</button>
                  </article>
                ))}
                {!projects.length && (
                  <div className="empty-state">
                    <FolderOpen size={40} />
                    <h3>Chưa có dự án nào</h3>
                    <p>Tạo dự án đầu tiên và lưu để tiếp tục bất cứ lúc nào.</p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <h1>Tạo câu chuyện tiếp theo</h1>
                </div>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => run(() => save())}
                >
                  <Save size={16} />
                  Lưu dự án
                </button>
              </div>
              <div className="workflow">
                {tabs.map((label, i) => (
                  <React.Fragment key={label}>
                    <button
                      className={tab === i ? "current" : ""}
                      onClick={() => setTab(i)}
                    >
                      <span className={i < tab ? "complete" : ""}>
                        {i < tab ? (
                          <Check size={14} />
                        ) : (
                          String(i + 1).padStart(2, "0")
                        )}
                      </span>
                      {label}
                    </button>
                    {i < 4 && <div className="step-line" />}
                  </React.Fragment>
                ))}
              </div>
              {error && (
                <div role="alert" className="alert error">
                  <span>{error}</span>
                  <button
                    aria-label="Đóng thông báo"
                    onClick={() => setError("")}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {notice && (
                <div role="status" className="alert success">
                  <CheckCircle2 size={17} />
                  {notice}
                  <button
                    aria-label="Đóng thông báo"
                    onClick={() => setNotice("")}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {(busy || backendBusy || /tác vụ khác đang chạy/i.test(error)) && (
                <div className="progress-card">
                  <LoaderCircle size={18} className="spin" />
                  <div>
                    <b>{stopping ? "Đang dừng tác vụ…" : progress?.message || "Đang kiểm tra tác vụ…"}</b>
                    <div className="progress-track">
                      <span style={{ width: `${progress?.percent || 2}%` }} />
                    </div>
                  </div>
                  <button type="button" className="stop-task" disabled={stopping} onClick={stopTask}>
                    {stopping ? <LoaderCircle className="spin" size={15} aria-hidden="true"/> : <Square size={13} fill="currentColor" aria-hidden="true"/>}
                    {stopping ? "Đang dừng…" : "Dừng tác vụ"}
                  </button>
                </div>
              )}
              <div className="editor-grid">
                <div className="editor-content">
                  <fieldset disabled={busy}>
                    {tab === 0 && (
                      <>
                        <section className="card">
                          <PlanChatPanel run={run} counts={counts} analyzeButton={analyzeButton} library={library} key={project.id} project={project} projects={projects} change={patch=>setProject(p=>p.id===project.id?{...p,...patch}:p)} send={discuss} apply={useProposal}/>
                          <details className="manual-plan"><summary>Nhập hoặc chỉnh bảng phân đoạn thủ công ({project.scenePlan?.length||0})</summary>
                          <ScenePlan rows={project.scenePlan || []} library={library} change={scenePlan => {
                            const timed = scenePlan.length && scenePlan.every(row => row.seconds > 0);
                            const total = scenePlan.reduce((sum,row) => sum + Math.round(row.seconds * 1000), project.outroDurationMs || 0) / 1000;
                            update(timed && total >= 5 && total <= 600 ? {scenePlan, duration:total} : {scenePlan});
                          }}/></details>
                          {project.sceneGuide && !project.scenePlan?.length && <>                          <label>Phân cảnh cần tìm (mỗi dòng một loại)
                            <textarea rows={4} maxLength={4000} disabled={busy} value={project.sceneGuide || ""} onChange={e => update({sceneGuide: e.target.value})} placeholder={"Setup sân khấu: kỹ thuật viên lắp đèn, kéo dây hoặc thử mic trước giờ diễn\nDiễn giả trình bày\nVận hành thiết bị: thao tác trên bàn điều khiển"} />
                            <small>Có thể để trống để AI tự phân loại. Sau khi đổi mô tả, chạy Phân tích footage để đối chiếu lại.</small>
                          </label></>}
                        </section>
                        <section className="card">
                          <div className="section-heading">
                            <div className="section-icon">
                              <Film size={20} />
                            </div>
                            <div>
                              <h2>Tư liệu riêng (tùy chọn)</h2>
                              <p>
                                {projectOnly(project)?"Chỉ dùng tư liệu đã bật bên dưới.":"Bạn có thể dùng kho chung khi chưa chọn file. Khi thêm file, mặc định chỉ tìm trong tư liệu đã chọn."}
                              </p>
                            </div>
                          </div>
                          <button
                            className="upload-zone"
                            onClick={() =>
                              run(async () => {
                                const a = await api!.importFootage();
                                if(a.length){
                                  const off=new Set(project.inactiveAssets?.map(a=>a.path.toLowerCase()));
                                  update(addSources(project,a.filter(asset=>!off.has(asset.path.toLowerCase()))));
                                }
                              })
                            }
                          >
                            <span className="upload-icon">
                              <Upload size={24} />
                            </span>
                            <strong>
                              {validAssets.length
                                ? "Đã nhập "+validAssets.length+" tài nguyên"+(counts?" · "+counts.complete+" đoạn đã phân tích":"")
                                : "Chọn thư mục footage"}
                            </strong>
                            <span>
                              Quét cả thư mục con · MP4, MOV, WebM, JPG, PNG
                            </span>
                            <span className="upload-cta">
                              <FolderOpen size={15} />
                              Duyệt thư mục
                            </span>
                          </button>
                          <div className="missing-footage-actions">
                            <button className="secondary" disabled={busy} onClick={()=>setView("stock")}><FolderOpen size={16}/>Chọn từ kho footage</button>
                            {analyzeButton}
                            {!!validAssets.length && <button type="button" className="secondary" disabled={busy} onClick={goToFootage}>Mở bước Footage</button>}
                          </div>
                          {!!validAssets.length && <p className="muted" role="status" style={{marginTop:10}}>
                            {analyzingHere ? progress?.message || "Đang chuẩn bị phân tích…" : "Dùng lại các đoạn đã lưu. Chỉ gửi đoạn chưa phân tích lên OpenAI khi bạn bấm phân tích."}
                          </p>}
                          <ProjectSources key={project.id} project={project} busy={busy||backendBusy} apply={applySources}/>
                          <div className="brand-heading">
                            <h3>Logo và outro</h3>
                            {(brand.logo || brand.outro) && <button type="button" className="secondary"
                              disabled={(!brand.logo || project.logo===brand.logo) && (!brand.outro || project.outro===brand.outro)}
                              onClick={()=>update(withBrand(project,brand,true))}>
                              <RotateCcw size={15}/>Khôi phục mặc định HBG
                            </button>}
                          </div>
                          <div className="asset-pickers">
                            {(["logo","outro"] as const).map(kind=>{
                              const file=project[kind];
                              const logo=kind==="logo";
                              const label=logo?"Logo":"Outro";
                              return <section className="brand-asset" key={kind} aria-label={label}>
                                <div className="brand-row">
                                  <strong>{label}</strong>
                                  <button type="button" className="secondary" onClick={()=>run(async()=>{
                                    const selected=await api!.selectFile(kind);
                                    if(selected)update(logo?{logo:selected}:{outro:selected,outroDurationMs:await api!.outroInfo(selected)});
                                  })}>
                                    {file?<FolderOpen size={15}/>:<Plus size={15}/>}
                                    {file?"Đổi":"Chọn"} {kind}
                                  </button>
                                  {file && <button type="button" className="brand-remove"
                                    title={"Gỡ "+kind+" khỏi dự án"} aria-label={"Gỡ "+kind+" khỏi dự án"}
                                    onClick={()=>update(logo?{logo:undefined,brandApplied:true}:{
                                      duration:project.beats.length?Math.max(5,project.duration-(project.outroDurationMs||0)/1000):project.duration,
                                      outro:undefined,outroDurationMs:undefined,brandApplied:true
                                    })}><X size={17}/></button>}
                                </div>
                                <small>{file ? basename(file) : logo?"PNG trong suốt · Hiện trên phần nội dung":"Video ghép cuối dự án"}
                                  {!logo && file && !!project.outroDurationMs && " · "+seconds(project.outroDurationMs)}
                                </small>
                                {file && <BrandPreview key={file} logo={logo} file={file} duration={logo?undefined:project.outroDurationMs}/>}
                              </section>;
                            })}
                          </div>
                        </section>
                        <section className="card">
                          <h2 id="ratio-heading">Tỉ lệ khung hình</h2>
                              <div className="ratios" role="group" aria-labelledby="ratio-heading">
                                {(["9:16", "1:1", "16:9"] as const).map((r) => (
                                  <button
                                    className={
                                      project.ratio === r ? "selected" : ""
                                    }
                                    key={r} aria-pressed={project.ratio===r}
                                    onClick={() => update({ ratio: r })}
                                  >
                                    <span
                                      style={{
                                        width: r === "9:16" ? 12 : 20,
                                        height: r === "16:9" ? 12 : 20,
                                      }}
                                    />
                                    {r}
                                  </button>
                                ))}
                              </div>
                        </section>
                      </>
                    )}
                    {tab === 1 && (
                      <section className="card">
                        {!!validAssets.length && <FootageAnalyzer onBackToChat={revising?backToChat:undefined} library={library} api={api} project={project} busy={busy} />}
                        {!validAssets.length && <div className="empty-state">
                          <FolderOpen size={38} />
                          <h3>Dự án sẽ tự tìm trong kho footage</h3><p>Chỉ các file khớp cảnh mới được thêm vào dự án. Không cần nhập trước.</p>
                          <button className="secondary" onClick={() => setTab(2)}>Tiếp tục đến kịch bản</button>
                        </div>}
                        {project.assets.some(a => a.error) && <div className="alert error">
                          {project.assets.filter(a => a.error).map(a => <p key={a.id}>{a.name}: {a.error}</p>)}
                        </div>}
                      </section>
                    )}
                    {tab === 2 && (
                      <section className="card">
                        <div className="section-heading">
                          <div className="section-icon">
                            <Subtitles size={20} />
                          </div>
                          <div>
                            <h2>Kịch bản & lời đọc</h2>
                            <p>
                              Voice Việt · Phụ đề Anh
                            </p>
                          </div>
                          <button
                            className="secondary"
                            onClick={() => {
                              const asset = validAssets[0];
                              update({
                                beats: [
                                  ...project.beats,
                                  {
                                    id: crypto.randomUUID(),
                                    voice: "",
                                    caption: "",
                                    overlay: "",
                                    assetId:asset?.id||"",
                                    missingFootage:asset?undefined:{suggestedFootage:"",reason:"Chờ tìm trong kho.",reanalyzeSuggestion:""},
                                    durationMs:asset?Math.min(3000,asset.durationMs):3000,
                                    sourceInMs: 0,
                                  },
                                ],
                              });
                            }}
                          >
                            <Plus size={16} />
                            Thêm cảnh
                          </button>
                          {!project.beats.length && <button className="secondary" disabled={busy} onClick={() => step("applyPlan")}>
                            {project.scenePlan?.length ? "Tạo cảnh từ bảng phân đoạn" : "Tạo cảnh từ lời đã nhập"}
                          </button>}
                        </div>
                        {project.beats.length > 0 && <div className="export-actions">
                          <button type="button" className="secondary" disabled={busy || !missingCount}
                            onClick={() => fillFromCache()}>Tìm và điền từ footage đã lưu ({missingCount})</button>
                          <button type="button" className="secondary" disabled={busy||backendBusy}
                            title="Thêm góc quay cho câu đang dùng một đoạn hình. Chỉ dùng footage đã phân tích, giữ nguyên lời đọc và phụ đề."
                            onClick={()=>fillFromCache(false,undefined,true)}>Chia cảnh theo lời thoại</button>
                          <button type="button" className="secondary" disabled={busy} onClick={()=>{
                            const suggestion="Sửa kịch bản theo footage đã phân tích trong dự án. Giữ chủ đề, ưu tiên giữ cảnh phù hợp, đổi hoặc gộp cảnh thiếu. Có thể rút ngắn video nếu cần. Nêu những gì đã thay đổi.";
                            setProject(prev=>({...prev,briefDraft:prev.briefDraft?.startsWith(suggestion)?prev.briefDraft:[suggestion,prev.briefDraft?.trim()].filter(Boolean).join("\n")}));
                            backToChat();
                          }}>Sửa kịch bản theo footage</button>
                          {!!missingCount && !!validAssets.length && <details>
                            <summary>Phân tích thêm footage</summary>
                            <label>Chọn một file để phân tích bằng OpenAI
                              <select value={extraFile} onChange={e => setExtraFile(e.target.value)}>
                                <option value="">Chọn file…</option>
                                {validAssets.map(a => <option key={a.id} value={a.id} title={a.path}>{a.name}</option>)}
                              </select>
                            </label>
                            <button type="button" className="secondary" disabled={busy || !validAssets.some(a => a.id === extraFile)}
                              onClick={() => fillFromCache(true)}>Phân tích phần chưa lưu (dùng API)</button>
                          </details>}
                        </div>}
                        <label className="script-switch-row">
                          <span>Không lặp cảnh (thiếu cảnh sẽ yêu cầu bổ sung footage)</span>
                          <span className="script-switch"><input type="checkbox" role="switch" checked={project.avoidRepeatedShots !== false} disabled={busy} onChange={e => update({ avoidRepeatedShots: e.target.checked })} /><span className="script-switch-track" aria-hidden="true" /></span>
                        </label>
                        <label className="script-switch-row">
                          <span>Yêu cầu footage phù hợp với kịch bản; báo bổ sung nếu thiếu</span>
                          <span className="script-switch"><input type="checkbox" role="switch" checked={project.requireMatchingFootage ?? !project.allowIllustrativeFootage} disabled={busy} onChange={e => update({ requireMatchingFootage: e.target.checked, allowIllustrativeFootage: !e.target.checked })} /><span className="script-switch-track" aria-hidden="true" /></span>
                        </label>
                        <p className="muted">Bật: bổ sung footage hoặc mở Footage để phân tích lại shot. Tắt: dùng footage hiện có làm minh họa, ghi chú những chỗ chưa khớp và giữ nguyên lời nhập.</p>
                        <label className="script-switch-row">
                          <span>Dùng ảnh placeholder cho cảnh thiếu footage (thay sau trong CapCut)</span>
                          <span className="script-switch"><input type="checkbox" role="switch" checked={!!project.useFootagePlaceholders} disabled={busy} onChange={e => {
                            const enabled = e.target.checked;
                            void run(async () => {
                              if (!api?.preparePlaceholders) throw new Error("Hãy đóng và mở lại ứng dụng để nạp tùy chọn placeholder.");
                              const next = await api.preparePlaceholders({ ...project, useFootagePlaceholders: enabled,
                                beats:enabled?project.beats.map(b=>b.usePlaceholder===false?{...b,usePlaceholder:undefined}:b):project.beats });
                              setProject(next);
                              setNotice(next.outputNotice || (enabled ? "Đã bật placeholder cho các cảnh thiếu footage." : "Đã tắt placeholder; các cảnh thiếu hình đang chờ bổ sung."));
                            });
                          }} /><span className="script-switch-track" aria-hidden="true" /></span>
                        </label>
                        <p className="muted">Giữ nguyên lời đọc và thời lượng. Ảnh placeholder sẽ nằm trên track hình trong CapCut để bạn thay bằng footage thật.</p>
                        <label className="script-switch-row">
                          <span>Nền mờ · Video chính 137%</span>
                          <span className="script-switch"><input type="checkbox" role="switch" checked={project.backgroundFill === "blur"} disabled={busy} onChange={e => update({ backgroundFill: e.target.checked ? "blur" : "crop" })} /><span className="script-switch-track" aria-hidden="true" /></span>
                        </label>
                        <p className="muted">Video chính được phóng to và căn giữa trên nền mờ. Tắt để cắt hình phủ đầy khung.</p>
                        {!!spoken.length && <div className="caption-tools">
                          <button type="button" className="secondary" disabled={busy || !hasVoice}
                            onClick={()=>translate(untranslated.length?untranslated:spoken.map(({i})=>i))}>
                            <Languages size={16}/>{translating===-1?"Đang dịch…":untranslated.length?"Dịch phụ đề còn thiếu ("+untranslated.length+")":"Dịch lại toàn bộ phụ đề"}
                          </button>
                          <small>{hasVoice ? "Mỗi dòng phụ đề đã dịch bám theo một cụm lời Việt. Giữ số dòng khi chỉnh bản dịch để giữ các mốc." : "Tạo voice từ lời Việt trước. App sẽ dùng timestamp ElevenLabs để chia và dịch từng cụm qua OpenAI."}</small>
                        </div>}
                        {error.includes("NEEDS_INPUT") && <div className="export-actions">
                          <button className="secondary" onClick={() => setTab(0)}>Bổ sung footage</button>
                          <button className="secondary" onClick={() => setTab(1)}>Xem / phân tích lại footage</button>
                          <button className="secondary" disabled={busy} onClick={() => update({ requireMatchingFootage: false, allowIllustrativeFootage: true })}>Dùng footage hiện có (rồi bấm chia cảnh)</button>
                        </div>}
                        {!project.beats.length && !project.scenePlan?.length && <label>Lời đọc có sẵn
                          <textarea rows={8} maxLength={20000} disabled={busy} value={project.scriptInput || ""}
                            placeholder="Dán lời đọc hoặc kịch bản của bạn vào đây. Ví dụ: Nếu là khách hàng, bạn sẽ chấm chất lượng ở hình ảnh hay ở cách xử lý tình huống?"
                            onChange={e => update({ scriptInput: e.target.value })} />
                          <small>Mỗi dòng tạo một cảnh. Bạn có thể chọn footage sau.</small>
                        </label>}
                        {!project.beats.length ? (
                          <div className="empty-state">
                            <Subtitles size={38} />
                            <h3>Chưa có cảnh</h3>
                            <p>
                              Tạo cảnh từ nội dung đã nhập hoặc chọn Thêm cảnh.
                            </p>
                          </div>
                        ) : (
                          project.beats.map((b, i) => (
                            <div className={`beat-editor scene-card ${b.missingFootage || !b.assetId ? "scene-card-pending" : ""}`} key={b.id} role="group" aria-label={`Phân cảnh ${i+1}`}>
                              <div className="beat-title">
                                <span>
                                  Phân cảnh {String(i + 1).padStart(2, "0")}{b.sceneCodes?.length ? " · " + b.planSegment + " · " + b.sceneCodes.join(" / ") : ""}
                                </span>
                                <button
                                  aria-label={`Xóa phân cảnh ${i+1}`} title="Xóa phân cảnh"
                                  onClick={() =>
                                    update({
                                      beats: removePicture(project.beats,i),
                                      captionCues: undefined,
                                    })
                                  }
                                >
                                  <X size={14} />
                                </button>
                                <small className="scene-status">
                                  {seconds(b.durationMs)} ·{" "}
                                  {b.placeholderFor ? "Placeholder · Thay trong CapCut" : b.missingFootage || !b.assetId ? "Chờ footage" : hasVoice ? "Đã căn voice" : "Đã chọn footage · Timing tạm"}
                                </small>
                              </div>
                              <div className="scene-body">
                                <div className="scene-fields">
                                  {!b.missingFootage && <ScenePreview asset={project.assets.find(a => a.id === b.assetId)} start={b.sourceInMs} duration={b.durationMs} ratio={project.ratio} fill={project.backgroundFill} />}
                                  {b.assetId && <p>Footage · {project.assets.find(a => a.id === b.assetId)?.name}</p>}
                                  <label>
                                    Mô tả cảnh / Footage cần chọn
                                    <textarea rows={3} maxLength={20000}
                                      value={sceneDescription(b, project.assets.find(a => a.id === b.assetId))}
                                      onChange={e => update({ beats: project.beats.map(x => x.id === b.id ? { ...x, sceneDescription: e.target.value } : x) })}
                                      placeholder="Ví dụ: Cận cảnh kỹ thuật viên kiểm tra thiết bị, sau đó trung cảnh cả đội phối hợp tại sân khấu." />
                                    <small className="field-hint">Ghi chú chọn hình; không đưa vào voice hoặc phụ đề. Có thể chỉnh theo footage bạn muốn tìm.</small>
                                  </label>
                                {(b.missingFootage || b.placeholderFor) && <button type="button" className="primary" disabled={busy || backendBusy} onClick={()=>fillFromCache(false,b.id)}>Tìm và ghép cho cảnh này</button>}
                                <MissingSceneAnalysis api={api} project={project} beat={b} run={run} onAssign={(asset, startMs) => {
                                  update({beats:project.beats.map(x => x.id === b.id ? {
                                    ...x, assetId:asset.id, sourceInMs:startMs, missingFootage:undefined,
                                    placeholderFor:undefined, placeholderSource:undefined, usePlaceholder:undefined,
                                  } : x)});
                                  setNotice(`Đã gán ${asset.name} cho cảnh ${i + 1}.`);
                                }} />
                                    <div className="timing-fields">
                                      <label>
                                        Điểm bắt đầu nguồn (s)
                                        <input
                                          type="number"
                                          min={0}
                                          step={0.1}
                                          value={b.sourceInMs / 1000}
                                          onChange={(e) => {
                                            const n = Number(e.target.value);
                                            if (n >= 0)
                                              update({
                                                beats: project.beats.map(
                                                  (x, j) =>
                                                    j === i
                                                      ? {
                                                          ...x,
                                                          sourceInMs:
                                                            Math.round(
                                                              n * 1000,
                                                            ),
                                                        }
                                                      : x,
                                                ),
                                              });
                                          }}
                                        />
                                      </label>
                                      <label>
                                        Độ dài cảnh (s)
                                        <input
                                          type="number"
                                          min={0.1}
                                          step={0.1}
                                          value={b.durationMs / 1000}
                                          onChange={(e) => {
                                            const n = Number(e.target.value);
                                            if (n >= 0.1)
                                              update({
                                                beats: project.beats.map(
                                                  (x, j) =>
                                                    j === i
                                                      ? {
                                                          ...x,
                                                          durationMs:
                                                            Math.round(
                                                              n * 1000,
                                                            ),
                                                        }
                                                      : x,
                                                ),
                                              });
                                          }}
                                        />
                                      </label>
                                    </div>
                              <FootagePicker assets={project.assets} beat={b} disabled={busy} onAssign={(asset,startMs)=>{
                                if(project.avoidRepeatedShots !== false) {
                                  const duplicate=project.beats.find(x=>x.id!==b.id && project.assets.find(a=>a.id===x.assetId)?.path===asset.path && (asset.kind==="image" || (startMs<x.sourceInMs+x.durationMs && startMs+b.durationMs>x.sourceInMs)));
                                  if(duplicate) throw new Error("Đoạn này trùng footage của cảnh khác. Chọn đoạn khác hoặc tắt Không lặp cảnh.");
                                }
                                update({beats:project.beats.map(x=>x.id===b.id?{...x,sceneDescription:sceneDescription(x,project.assets.find(a=>a.id===x.assetId)),assetId:asset.id,sourceInMs:startMs,missingFootage:undefined,placeholderFor:undefined,usePlaceholder:undefined,placeholderSource:undefined}:x),outputNotice:undefined});
                                setNotice(`Đã chọn thủ công footage cho cảnh ${i+1}; không gọi AI phân tích lại.`);
                              }} />
                              {b.missingFootage && <div className="info-note" style={{display:"block"}}>
                                <strong>Cảnh {i+1} — Chờ bổ sung footage</strong>
                                <p>Cần hình: {b.sceneDescription || b.missingFootage.suggestedFootage || b.voice}</p>
                                <p>{b.missingFootage.reason} · Cần tổng cộng {seconds(b.durationMs)}</p>
                                {b.missingFootage.reanalyzeSuggestion && <p>Gợi ý phân tích lại: {b.missingFootage.reanalyzeSuggestion}</p>}
                                <div className="missing-footage-actions">
                                <button className="primary" disabled={busy} onClick={() => run(async () => {
                                  const imported = await api!.importFootage(true);
                                  if(!imported.length) return;
                                  const a=imported[0];
                                  if(a.error) throw new Error(a.error);
                                  if(a.kind === "video" && a.durationMs < b.durationMs) throw new Error(`Video dài ${seconds(a.durationMs)}, cảnh cần ${seconds(b.durationMs)}. Hãy chọn video dài hơn.`);
                                  const existing=project.assets.find(x=>x.path===a.path);
                                  const chosen=existing || a;
                                  const next={...project,...addSources(project,[a]),beats:project.beats.map(x=>x.id===b.id?{...x,sceneDescription:sceneDescription(x,project.assets.find(a=>a.id===x.assetId)),assetId:chosen.id,sourceInMs:0,missingFootage:undefined,placeholderFor:undefined,usePlaceholder:undefined,placeholderSource:undefined}:x),output:undefined,outputNotice:undefined};
                                  update(next);
                                  await save(next);
                                  setNotice(`Đã gán ${a.name} cho cảnh ${i+1}. Các cảnh khác được giữ nguyên.`);
                                })}>Chọn file bổ sung cho cảnh này</button>
                                </div>

                              </div>}

                              {speech[i].i===i ? <>
                                <label id={"narration-"+i}>
                                  Lời ElevenLabs{speech[i].last>i?" · Cảnh "+(i+1)+"–"+(speech[i].last+1):""}
                                  <textarea rows={3} value={speech[i].voice}
                                    onChange={e=>update({beats:editNarration(project.beats,speech[i],"voice",e.target.value)})}/>
                                </label>
                                <div className="caption-field">
                                  <div className="caption-tools">
                                    <label htmlFor={"caption-"+i}>Phụ đề tiếng Anh</label>
                                    <button type="button" className="secondary" disabled={busy || !hasVoice || !speech[i].voice.trim()}
                                      title="Dịch từng cụm theo dấu câu và mốc voice" onClick={()=>translate([i],i)}>
                                      <Languages size={15}/>{translating===i?"Đang dịch…":speech[i].caption.trim()?"Dịch lại phân đoạn":"Dịch sang tiếng Anh"}
                                    </button>
                                  </div>
                                  <textarea id={"caption-"+i} rows={3} value={speech[i].caption}
                                    placeholder="Nhập phụ đề hoặc dịch từ toàn bộ lời đọc phía trên…"
                                    onChange={e=>update({beats:editNarration(project.beats,speech[i],"caption",e.target.value)})}/>
                                </div>
                              </> : <div className="info-note">
                                <span>Dùng chung lời đọc và phụ đề với cảnh {speech[i].i+1}.</span>
                                <button className="secondary" type="button" onClick={()=>document.getElementById("narration-"+speech[i].i)?.querySelector("textarea")?.focus()}>Xem lời đọc</button>
                              </div>}
                              <label className="script-switch-row">
                                <span>Dùng placeholder cho phân cảnh này</span>
                                <span className="script-switch"><input type="checkbox" role="switch"
                                  checked={!!project.assets.find(a => a.id === b.assetId)?.placeholder} disabled={busy}
                                  onChange={e => {
                                    const enabled = e.target.checked;
                                    void run(async () => {
                                      if (!api?.preparePlaceholders) throw new Error("Hãy đóng và mở lại ứng dụng để nạp tùy chọn placeholder.");
                                      const next = await api.preparePlaceholders({ ...project, beats: project.beats.map(x => x.id === b.id ? {
                                        ...x, usePlaceholder: enabled,
                                        sceneDescription: sceneDescription(x, project.assets.find(a => a.id === x.assetId)),
                                      } : x) });
                                      setProject(next);
                                      setNotice(enabled ? `Cảnh ${i + 1} đã dùng placeholder để thay footage trong CapCut.` : `Đã tắt placeholder cho cảnh ${i + 1}.`);
                                    });
                                  }} /><span className="script-switch-track" aria-hidden="true" /></span>
                              </label>
                            </div>
                                </div>
                              </div>
                          ))
                        )}
                        {project.beats.length > 0 && (
                          <button
                            className="primary"
                            onClick={() => step("voice")}
                            disabled={project.beats.some(b => !b.assetId || b.missingFootage)}
                          >
                            <AudioLines size={17} />
                            Tạo voice ElevenLabs
                          </button>
                        )}
                        {!hasVoice && !!project.beats.length && <p className="muted">Giữ tốc độ gốc 1×. Căn các cảnh và phụ đề theo bản thu, sau đó ghép outro. Tạo bản thu mới có thể phát sinh phí ElevenLabs.</p>}
                        {hasVoice && (
                          <div
                            className="info-note"
                            style={{ flexDirection: "column" }}
                          >
                            <strong>
                              Nghe lại voice ·{" "}
                              {seconds(project.voiceDurationMs || 0)}
                            </strong>
                            <audio
                              controls
                              src={media(project.voicePath)}
                              style={{ width: "100%" }}
                            />
                          </div>
                        )}
                        {project.flags.map((f, i) => (
                          <div key={i} className="info-note">
                            {f}
                          </div>
                        ))}
                      </section>
                    )}
                    {tab === 3 && (
                      <section className="card">
                        <div className="section-heading">
                          <div className="section-icon">
                            <Download size={20} />
                          </div>
                          <div>
                            <h2>Sẵn sàng chia sẻ câu chuyện</h2>
                            <p>
                              Xuất bản dựng hoặc bàn giao kế hoạch cho editor.
                            </p>
                          </div>
                        </div>
                        {hasVoice && <div className="info-note" style={{flexDirection:"column",gap:10}}>
                          <strong>Nghe lại voice · {seconds(project.voiceDurationMs || 0)} · Tổng video {seconds(Math.round(project.duration*1000))}</strong>
                          <audio controls preload="metadata" aria-label="Nghe lại giọng đọc trước khi xuất" src={media(project.voicePath)} style={{width:"100%"}} />
                        </div>}
                        <PublishPanel p={project} edit={patch=>setProject(prev=>({...prev,...patch}))}/>
                        <div className="info-note transition-options">
                          <label style={{display:"flex",alignItems:"center",gap:14}}><strong>Chuyển hình</strong>
                            <select style={{maxWidth:240}} disabled={busy} value={project.transition??"auto"} onChange={e=>update({transition:e.target.value as Project["transition"]})}>
                              <option value="auto">Tự động</option><option value="fade">Fade · Qua màu đen</option><option value="dissolve">Cross Dissolve · Hòa hình</option><option value="zoom">Zoom · Phóng nhẹ</option><option value="cut">Cắt thẳng</option>
                            </select>
                          </label>
                          <label className="script-switch-row"><span>Beat Sync · Căn chuyển hình theo nhịp nhạc</span>
                            <span className="script-switch"><input type="checkbox" role="switch" disabled={busy||!hasSound(project)||!musicFor(project).bpm||project.transition==="cut"} checked={hasSound(project)&&!!musicFor(project).bpm&&project.transition!=="cut"&&project.beatSync!==false} onChange={e=>update({beatSync:e.target.checked})}/><span className="script-switch-track" aria-hidden="true"/></span>
                          </label>
                          <span>{bridges(project).length} đoạn chuyển hình · 0,6 giây mỗi đoạn. Giữ nguyên lời đọc và phụ đề.</span>
                          <button className="secondary" style={{justifySelf:"start"}} disabled={busy} onClick={()=>setView("audio")}><AudioLines size={16}/>Chọn nhạc và SFX</button>
                        </div>
                        <SoundPanel key={project.id+project.updatedAt+project.voicePath+project.soundEnabled} p={project} busy={busy} toggle={soundEnabled=>update({soundEnabled})}/>
                        <div className="export-spec">
                          <Film size={30} />
                          <div>
                            <h3>MP4 · H.264 / AAC stereo</h3>
                            <p>
                              {project.ratio === "9:16"
                                ? "1080 × 1920"
                                : project.ratio === "1:1"
                                  ? "1080 × 1080"
                                  : "1920 × 1080"}{" "}
                              · 30 fps · BT.709
                            </p>
                          </div>
                          <span className="tag">{project.ratio}</span>
                        </div>
                        <div className="info-note">
                          Bản dựng hỗ trợ chuyển hình, crop giữa khung, voice,
                          logo và phụ đề.
                          Chưa có collage, chỉnh crop hoặc ghép intro tự
                          động. Outro được ghép cuối, giữ âm thanh gốc và tính
                          trong tổng thời lượng.
                        </div>
                        <div className="export-actions">
                          <button
                            className="primary"
                            onClick={() => step("render")}
                          >
                            <Download size={17} />
                            Xuất MP4
                          </button>
                          <button
                            className="secondary"
                            onClick={() =>
                              run(async () => {
                                const file = await api!.exportPlan(project);
                                if (file)
                                  setNotice(
                                    `Đã xuất JSON và SRT${hasVoice ? "" : " với timing tạm"}.`,
                                  );
                              })
                            }
                          >
                            Xuất timeline JSON + SRT
                          </button>
                          <details className="draft-options">
                          <summary>Ghi đè một draft CapCut có sẵn</summary>
                          <label>Thư mục của dự án cần thay timeline
                            <input value={capcutPath} onChange={e => setCapcutPath(e.target.value)} placeholder="Chọn hoặc dán đường dẫn tới dự án có sẵn" />
                            <small>Thư mục dự án đã tạo trong CapCut, chứa draft_content.json và draft_meta_info.json.</small>
                          </label>
                          <div className="action-row">
                          <button className="secondary" disabled={busy} onClick={() => run(async () => {
                            const folder = await api!.chooseCapCutDraft();
                            if (folder) setCapcutPath(folder);
                          })}>Chọn thư mục draft…</button>
                          <button className="secondary" disabled={!project.beats.length || !capcutPath.trim()} onClick={() => run(async () => {
                            if (!window.confirm(`Đóng draft trong CapCut trước khi tiếp tục. Xuất vào: ${capcutPath.trim()}\nDraft hiện tại sẽ được sao lưu và thay bằng timeline chỉnh sửa. Tiếp tục?`)) return;
                            const folder = await api!.exportCapCut(project, capcutPath.trim());
                            setNotice(`Đã xuất timeline chỉnh sửa vào ${folder}. Mở lại draft này trong CapCut; kiểm tra bố cục chữ và âm lượng trước khi xuất video.`);
                          })}>
                            Xuất draft CapCut chỉnh sửa
                          </button>
                          </div>
                          </details>
                        </div>
                        {project.output && (
                          <div className="result-card">
                            <CheckCircle2 size={23} />
                            <div>
                              <b>Video đã được xuất</b>
                              <p>{basename(project.output)}</p>
                              {project.outputNotice && (
                                <p>{project.outputNotice}</p>
                              )}
                            </div>
                            <button
                              className="secondary"
                              onClick={() => api?.reveal(project.output!)}
                            >
                              <FolderOpen size={16} />
                              Mở thư mục
                            </button>
                            <button
                              className="secondary"
                              onClick={() =>
                                run(async () => {
                                  const p = await api!.saveVideoCopy(project);
                                  setProject(p);
                                  setNotice(
                                    p.outputNotice || "Đã lưu bản sao video.",
                                  );
                                })
                              }
                            >
                              <Save size={16} />
                              Lưu bản sao
                            </button>
                          </div>
                        )}
                      </section>
                    )}
                  </fieldset>
                  <div className="editor-footer">
                    <span>
                      <ShieldCheck size={15} />
                      Dự án lưu cục bộ trên thiết bị của bạn
                    </span>
                    <div>
                      {tab > 0 && (
                        <button
                          className="secondary"
                          onClick={() => setTab(tab===2 && !validAssets.length ? 0 : tab-1)}
                        >
                          <ArrowLeft size={16} />
                          Quay lại
                        </button>
                      )}
                      {tab < tabs.length - 1 && (
                        <button
                          className="primary"
                          onClick={() => setTab(tab===0 && !validAssets.length ? 2 : tab+1)}
                        >
                          Tiếp tục
                          <ArrowRight size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {tab === tabs.length - 1 && !hasVoice && !!project.beats.length && <p className="muted">Video sẽ theo thời lượng giọng đọc gốc và outro. Tạo bản thu mới có thể phát sinh phí ElevenLabs.</p>}
                <div className="editor-bottom-actions">
                  <button className="secondary" disabled={busy || backendBusy} onClick={() => generate(true)}>Dựng và xuất draft CapCut</button>
                  <button
                    className="generate-button"
                    disabled={busy || backendBusy}
                    onClick={() => generate(false)}
                  >
                    {busy ? (
                      <LoaderCircle size={19} className="spin" />
                    ) : (
                      <Sparkles size={19} />
                    )}
                    Dựng và xuất MP4
                    <ArrowRight size={18} />
                  </button>
                </div>
              </div>
            </>
          )}
          <footer>
            CRAFTED FOR THE HBG OFFICIAL{" "}
            <span>Ý tưởng tốt. Câu chuyện hay.</span>
          </footer>
        </main>
      </div>
      {footageRequest?.projectId === project.id && <div className="modal-backdrop">
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="one-touch-footage-title">
          <h2 id="one-touch-footage-title">Bổ sung footage để tiếp tục</h2>
          <p>Sau khi nhập, app sẽ tìm đoạn phù hợp và tiếp tục dựng.</p>
          <ul>
            {footageRequest.missing.map(number=>{
              const beat=project.beats[number-1];
              const description=beat?.missingFootage?.suggestedFootage || beat?.sceneDescription || beat?.voice;
              return <li key={number}><strong>Cảnh {number}</strong>{description ? ` · ${description}` : ""}{beat ? ` · ${seconds(beat.durationMs)}` : ""}</li>;
            })}
          </ul>
          <label>Link HTTPS tải trực tiếp video hoặc ảnh
            <input value={footageLink} onChange={event=>setFootageLink(event.target.value)} disabled={busy} placeholder="https://…" />
          </label>
          <div className="missing-footage-actions">
            <button className="primary" disabled={busy || !footageLink.trim()} onClick={()=>generate(footageRequest.toCapCut,"link")}>Nhập link và tiếp tục</button>
            <button className="secondary" disabled={busy} onClick={()=>generate(footageRequest.toCapCut,"file")}>Chọn file</button>
            <button className="secondary" disabled={busy} onClick={()=>generate(footageRequest.toCapCut,"folder")}>Chọn thư mục</button>
            <button className="secondary" disabled={busy} onClick={()=>setFootageRequest(undefined)}>Về kịch bản</button>
          </div>
          {busy && <p role="status">{progress?.message || notice || "Đang xử lý footage…"}</p>}
          {error && <p role="alert" className="alert error">{error}</p>}
        </section>
      </div>}
      {settingsOpen && (
        <SettingsModal
          status={status}
          close={() => setSettingsOpen(false)}
          saved={(s) => {
            setStatus(s);
            setNotice("Đã lưu cấu hình.");
          }}
          busy={busy}
        />
      )}
    </div>
  );
}
function BrandPreview({file,logo,duration}:{file:string;logo?:boolean;duration?:number}) {
  const [failed,setFailed]=useState(false);
  const [large,setLarge]=useState(false);
  if(logo)return failed?<p role="alert">Không đọc được logo. Hãy chọn lại ảnh.</p>:
    <button type="button" className={"logo-preview"+(large?" enlarged":"")} aria-pressed={large}
      aria-label={large?"Thu nhỏ logo":"Phóng to logo"} onClick={()=>setLarge(!large)}>
      <img src={media(file)} alt="Xem trước logo" onError={()=>setFailed(true)}/>
    </button>;
  return failed?<ScenePreview autoOpen asset={{kind:"video",path:file,name:basename(file)||"Outro"}} start={0} duration={duration||600000}/>:
    <video className="outro-preview" controls playsInline preload="auto" aria-label="Xem trước outro" src={media(file)} onError={()=>setFailed(true)}/>;
}

function CapCutDestination() {
  const [folder,setFolder]=useState("");
  const [checking,setChecking]=useState(true);
  const [error,setError]=useState("");
  const [refreshed,setRefreshed]=useState(false);
  async function check(choose=false,initial=false){
    setChecking(true);
    setError("");
    setRefreshed(false);
    try {
      if(!api?.capCutRoot)throw new Error("Mở lại ứng dụng để tìm thư mục CapCut.");
      const path=await api.capCutRoot(choose);
      setFolder(path??"");
      setRefreshed(!!path && !initial);
    } catch(e){setError((e as Error).message.replace(/^Error invoking remote method .*?Error: /,""));}
    finally{setChecking(false);}
  }
  useEffect(()=>{void check(false,true);},[]);
  return <section className="capcut-destination">
    <strong>Thư mục xuất draft CapCut</strong>
    <div role="status">
      {checking?"Đang tìm kho dự án trên máy…":folder?
        <><span>{refreshed?"Đã xác nhận đường dẫn":"Nơi lưu draft mới"}</span>
        <div className="capcut-location">{folder}</div></>:
        "Chưa tìm thấy kho draft. Mở CapCut → Cài đặt → Dự án để xem đường dẫn lưu. Chọn thư mục chứa root_meta_info.json, ứng dụng sẽ ghi nhớ ngay trên máy này."}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="export-actions">
      <button type="button" className="secondary" disabled={checking} onClick={()=>check()}>
        <Search size={16}/>Tự tìm đường dẫn
      </button>
      {!folder && !checking && <button type="button" className="secondary" onClick={()=>check(true)}>
        <FolderOpen size={16}/>Chọn thư mục…
      </button>}
    </div>
  </section>;
}

function SettingsModal({
  status,
  close,
  saved,
  busy,
}: {
  status?: SettingsStatus;
  close: () => void;
  saved: (s: SettingsStatus) => void;
  busy: boolean;
}) {
  const [form, setForm] = useState({
    geminiKey: "",
    reuse: status?.reuse ?? defaultReuse,
    geminiModel: status?.geminiModel || "gemini-3.8-flash",
    openaiKey: "",
    elevenKey: "",
    model: status?.model || "gpt-4.1-mini",
    voiceId: status?.voiceId || "",
    voiceModel: status?.voiceModel || "eleven_multilingual_v2",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [cloudUrl,setCloudUrl]=useState(status?.cloudSource??"");
  const [syncTime,setSyncTime]=useState(status?.syncedAt??"");
  const [syncing,setSyncing]=useState(false);
  const cloudSample=JSON.stringify({model:form.model,geminiModel:form.geminiModel,voiceId:form.voiceId,voiceModel:form.voiceModel,reuse:form.reuse},null,2);
  const [configNotice, setConfigNotice] = useState("");
  const [includeKeys, setIncludeKeys] = useState(false);
  const [storedKey, setStoredKey] = useState("");
  const [keyEdited, setKeyEdited] = useState(false);
  const [storedElevenKey, setStoredElevenKey] = useState("");
  const [elevenKeyEdited, setElevenKeyEdited] = useState(false);
  useEffect(() => {
    let mounted = true;
    if (!api) return;
    Promise.all([api.savedOpenAIKey(), api.savedElevenLabsKey()]).then(([openai, eleven]) => {
      if (mounted) {
        setStoredKey(openai);
        setStoredElevenKey(eleven);
      }
    }).catch(() => {
      if (mounted) setError("Không đọc được khóa API đã lưu.");
    });
    return () => { mounted = false; };
  }, []);
  async function transferConfig(action: "export" | "import" | "sync") {
    setSyncing(action==="sync");
    setSaving(true); setError(""); setConfigNotice("");
    try {
      if (!api?.exportSettings || !api?.importSettings) throw new Error("Hãy đóng và mở lại ứng dụng để nạp chức năng config.");
      if (action === "export") {
        const file = await api.exportSettings(form, includeKeys);
        if (file) setConfigNotice(`Đã xuất config: ${file}`);
      } else {
        const next = action==="sync"?await api.syncSettings(cloudUrl):await api.importSettings();
        if (next) {
          saved(next);
          const [openai, eleven] = await Promise.all([api.savedOpenAIKey(), api.savedElevenLabsKey()]);
          setStoredKey(openai);
          setStoredElevenKey(eleven);
          setElevenKeyEdited(false);
          setKeyEdited(false);
          setForm({ reuse: next.reuse ?? defaultReuse, geminiKey: "", openaiKey: "", elevenKey: "", geminiModel: next.geminiModel, model: next.model, voiceId: next.voiceId, voiceModel: next.voiceModel });
          setSyncTime(next.syncedAt??"");
          setConfigNotice(action==="sync"?"Đã đồng bộ và lưu cấu hình. Các khóa API trên máy được giữ nguyên.":"Đã nhập và lưu cấu hình. Các API keys không có trong file được giữ nguyên.");
        }
      }
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false);setSyncing(false); }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">MAKE IT YOURS</div>
            <h2 id="settings-title">Cài đặt ứng dụng</h2>
          </div>
          <button
            className="icon-button"
            aria-label="Đóng cài đặt"
            disabled={saving}
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>
        <p className="muted">
          Các ô OpenAI và ElevenLabs hiển thị khóa đang lưu trên máy này.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            setError("");
            try {
              if (!api) throw new Error("Cần mở ứng dụng Electron.");
              saved(await api.saveSettings(form));
              close();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setSaving(false);
            }
          }}
        >
          <fieldset disabled={busy || saving}>
            <AppUpdates/>
            <ReuseRules value={form.reuse} update={patch=>setForm(prev=>({...prev,reuse:{...prev.reuse,...patch}}))}/>
            <CapCutDestination/>
            <div className="config-transfer">
              <strong>Sao lưu / khôi phục config</strong>
              <p className="muted">Quy tắc dùng lại footage, model AI, Voice ID và voice model. Xuất theo các giá trị trong biểu mẫu; nhập sẽ áp dụng và lưu ngay.</p>
              <label className="script-switch-row">
                <span>Kèm API keys khi xuất (file sẽ chứa khóa dạng văn bản)</span>
                <span className="script-switch"><input type="checkbox" role="switch" checked={includeKeys} onChange={e => setIncludeKeys(e.target.checked)} /><span className="script-switch-track" aria-hidden="true" /></span>
              </label>
              <div className="export-actions">
                <button type="button" className="secondary" onClick={() => transferConfig("export")}><Download size={16} /> Xuất config</button>
                <button type="button" className="secondary" onClick={() => transferConfig("import")}><Upload size={16} /> Nhập config</button>
              </div>
              <div className="cloud-config">
                <strong>Đồng bộ từ cloud</strong>
                <label>Google Docs hoặc file JSON trên Google Drive
                  <input type="url" value={cloudUrl} onChange={e=>setCloudUrl(e.target.value)} placeholder="https://docs.google.com/…" />
                </label>
                <small>Chỉ tải khi bạn bấm đồng bộ. Link được nhớ sau lần đồng bộ thành công. Không đặt API key trong tài liệu.</small>
                <div className="export-actions">
                  <button type="button" className="primary" disabled={!cloudUrl.trim()} onClick={()=>transferConfig("sync")}><Download size={16}/>{syncing?"Đang tải…":"Đồng bộ ngay"}</button>
                  <button type="button" className="secondary" onClick={async()=>{
                    try{await navigator.clipboard.writeText(cloudSample);setConfigNotice("Đã sao chép JSON không kèm khóa. Dán vào Google Docs để chỉnh sửa.");}
                    catch{setError("Hãy sao chép nội dung ở mục Xem JSON mẫu.");}
                  }}>Sao chép JSON mẫu</button>
                </div>
                {syncTime && cloudUrl===status?.cloudSource && <small>Lần đồng bộ gần nhất · {new Date(syncTime).toLocaleString("vi-VN")}</small>}
                <details><summary>Xem JSON mẫu</summary><pre>{cloudSample}</pre></details>
              </div>
              {configNotice && <p role="status">{configNotice}</p>}
            </div>
            <label>
              OpenAI API key{" "}
              <span className="configured">
                {status?.openaiConfigured ? "Đã cấu hình" : "Chưa cấu hình"}
              </span>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={keyEdited ? form.openaiKey : storedKey}
                onChange={(e) => {
                  setKeyEdited(true);
                  setForm({ ...form, openaiKey: e.target.value });
                }}
                placeholder="Để trống để giữ khóa hiện tại"
              />
            </label>
            <label>
              OpenAI model
              <input
                value={form.model}
                required
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              />
            </label>
            <label>
              ElevenLabs API key{" "}
              <span className="configured">
                {status?.elevenConfigured ? "Đã cấu hình" : "Chưa cấu hình"}
              </span>
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={elevenKeyEdited ? form.elevenKey : storedElevenKey}
                onChange={(e) => {
                  setElevenKeyEdited(true);
                  setForm({ ...form, elevenKey: e.target.value });
                }}
                placeholder="Để trống để giữ khóa hiện tại"
              />
            </label>
            <div className="two-cols">
              <label>
                Voice ID
                <input
                  value={form.voiceId}
                  onChange={(e) =>
                    setForm({ ...form, voiceId: e.target.value })
                  }
                  placeholder="Voice ID của bạn"
                />
              </label>
              <label>
                Voice model
                <input
                  value={form.voiceModel}
                  required
                  onChange={(e) =>
                    setForm({ ...form, voiceModel: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="info-note">
              <ShieldCheck size={17} />
              {status?.secureStorage
                ? "Khóa được mã hóa bằng Electron safeStorage trên thiết bị này."
                : "Nếu hệ điều hành không hỗ trợ mã hóa, khóa chỉ được giữ trong phiên."}
            </div>
            {error && <div className="alert error">{error}</div>}
            <button type="submit" className="primary">
              {saving ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Save size={17} />
              )}
              Lưu cấu hình
            </button>
          </fieldset>
        </form>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

