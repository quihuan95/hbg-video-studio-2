import {version} from "../package.json";
import {AppUpdates} from "./AppUpdates";
import {PublishingView} from "./PublishingView";
import { FeedbackDialog } from "./FeedbackDialog";
import type { FeedbackKind } from "../shared/feedback";
import {editNarration,narrationGroups,removePicture,timedSubtitleGroup} from "../shared/narration";
import {publication} from "../shared/publication";
import {projectOnly} from "../shared/project-sources";
import {ProjectSources} from "./ProjectSources";
import {ThumbnailStudio} from "./ThumbnailStudio";
import {chatThumbnail,selectScene,type SceneChoices} from "./thumbnail-chat";
import type {CoverScene} from "../shared/thumbnail-scenes";
import {searchKey} from "../shared/stock-labels";
import {thumbnailRequest} from "../shared/thumbnail";
import {addSources,selectSources} from "../shared/project-sources";
import {stockChoices,stockRequest} from "../shared/stock-chat";
import {parseProjectSources} from "../shared/footage-paths";
import {sheetPaths,sheetPlan,sheetPublication,publicationRequest} from "../shared/sheet-plan";
import {defaultReuse} from "../shared/types";
﻿import { PlanChatPanel } from "./PlanChat";
import { StockView, ReuseRules } from "./StockView";
import { SceneLibrary } from "./SceneLibrary";
import { groupsFrom, defaultLibrary } from "../shared/scene-library";
import { ScenePreview } from "./ScenePreview";
import { SceneReviewPanel } from "./SceneReviewPanel";
import {wantsFootage,wantsProjectFootage} from "../shared/plan-intent";
import {usesTour} from "../shared/scene-library";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Download,
  Film,
  FolderOpen,
  LayoutDashboard,
  MessageSquarePlus,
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
  type ConfigImport,
  type Progress,
} from "../shared/types";
import "./styles.css";
import { FootageAnalyzer } from "./FootageAnalyzer";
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
const tabs = ["Nhập Sheet", "Bản dựng", "Xuất video"];

import { withBrand } from "../shared/video";

function PublishPanel({p,edit,run}:{p:Project;edit:(patch:Partial<Project>)=>void;run:(work:()=>Promise<void>)=>Promise<void>}){
  const [exported,setExported]=useState<{folder:string;stem:string}>();
  const [copied,setCopied]=useState(false);
  async function exportPost(){
    const result=await api!.exportPost(p);
    if(result){setExported(result);setCopied(false);}
  }
  const {title,description}=publication(p);
  return <section className="publish-panel">
    <div className="post-fields">
      <div><h3>Nội dung đăng</h3>
        <button type="button" className="secondary" disabled={p.postTitle===undefined&&p.postDescription===undefined}
          onClick={()=>edit({postTitle:undefined,postDescription:undefined})}>Dùng bản tự động</button></div>
      <label>Tiêu đề<input value={title} maxLength={160} onChange={e=>edit({postTitle:e.target.value})}/></label>
      <label>Mô tả<textarea rows={5} value={description} maxLength={5000} onChange={e=>edit({postDescription:e.target.value})}/></label>
      <button type="button" className="secondary" disabled={!title.trim()} onClick={()=>run(exportPost)}>
        <Download size={16}/>Xuất thumbnail &amp; nội dung
      </button>
      {exported?<div className="post-export-result" role="status">
        <small>Đã lưu ảnh và TXT tại {exported.folder}</small>
        <strong>Xuất video CapCut vào cùng thư mục với tên {exported.stem}.mp4</strong>
        <button type="button" className="text-button" onClick={()=>run(async()=>{
          await navigator.clipboard.writeText(exported.stem);
          setCopied(true);
        })}>{copied?"Đã sao chép":"Sao chép tên video"}</button>
      </div>:<small>Chọn thư mục để lưu ảnh và TXT. Khi xuất MP4 từ CapCut, dùng cùng tên để app tự ghép.</small>}
    </div>
  </section>;
}

function App() {
  const [thumbChoices,setThumbChoices]=useState<SceneChoices>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project>(createProject);
  const [brand, setBrand] = useState<Partial<Project>>({});
  const newProject = () => ({ ...createProject(), ...brand, brandApplied: Object.keys(brand).length > 0, ...status?.defaults });
  const [tab, setTab] = useState(0);
  const [view, setView] = useState<"editor" | "projects" | "stock" | "library" | "publishing">("editor");
  const [configRevision,setConfigRevision]=useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: FeedbackKind; step: string; error: string }>();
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
    if (!api || busy || (!project.thumbnail && !project.briefDraft && project.projectNotes===undefined && !project.briefDocuments && !project.planChat && !project.assets.length && !project.scenePlan?.length && !project.sceneGuide?.trim() && !project.scriptInput?.trim() && !project.title))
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
      setProject(current => current.id === initialId && !current.brandApplied ? { ...defaults, ...current, brandApplied: Object.keys(defaults).length > 0 } : current);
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
      .then(saved=>{
        setStatus(saved);
        if(saved.defaults)setProject(current=>current.id===initialId?{...current,...saved.defaults}:current);
      })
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
  const groups=narrationGroups(project.beats);
  const speech=groups.flatMap(g=>Array.from({length:g.last-g.i+1},()=>g));
  const lastRepair=React.useRef("");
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
  async function prepareInputs(input: Project, message: string, keep: (next:Project)=>void) {
    let p = input;
    const source = parseProjectSources(message);
    const knownLinks = new Set(p.importedLinks);
    let sheet=false;
    const failures: string[] = [];
    async function persist(next: Project) {
      await api!.save(next);
      p=next;
      keep(p);
    }
    function useAssets(assets: Asset[]) {
      return persist({...p,...addSources(p,assets),projectSourcesOnly:true,allowStockFallback:false});
    }
    const localDocs = source.paths.filter(file=>/\.(docx?|xlsx?|csv|txt)$/i.test(file));
    async function readDocument(location: string) {
      const document = await api!.readBrief(location);
      const page = document?.pages.find(item=>item.text.includes("\t") && /time\s*(?:line|code)/i.test(item.text)) || document?.pages[0];
      if(!page?.text.trim())throw new Error("Không tìm thấy nội dung đọc được.");
      if(page.text.length>20000)throw new Error("Tài liệu vượt 20.000 ký tự. Hãy gửi trang tính hoặc tài liệu ngắn hơn.");
      const isSheet=/^https:\/\/docs\.google\.com\/spreadsheets\//i.test(location)||/\.(?:xlsx?|csv)$/i.test(location);
      if(isSheet)sheet=true;
      if(p.briefDocuments?.some(d=>d.text===page.text))return;
      const proposal = sheetPlan(page.text,p,library);
      if(proposal)sheet=true;
      const metadata=publicationRequest(message)?undefined:sheetPublication(page.text);
      const fields=metadata&&"fields" in metadata?metadata.fields:{};
      const docs=p.briefDocuments??[];
      const previous=docs.find(d=>d.source===location);
      const documents=docs.filter(d=>d!==previous);
      await persist({...p,briefDocuments:[...documents,{source:location,
        name:document?.name || (location.includes("/spreadsheets/") ? "Google Sheets" : basename(location) || "Tài liệu"),
        text:page.text,enabled:true
      }],...(proposal?{planChat:{turns:p.planChat?.turns??[],proposal}}:{}),
        postTitle:fields.postTitle??p.postTitle,postDescription:fields.postDescription??p.postDescription});
    }
    const processLink = async (link: string, footageOnly = false) => {
      if(knownLinks.has(link)&&!/^https:\/\/docs\.google\.com\/spreadsheets\//i.test(link))return;
      try {
        if(!footageOnly && /^https:\/\/docs\.google\.com\//i.test(link))await readDocument(link);
        else if(!footageOnly && /^https:\/\/drive\.google\.com\//i.test(link)){
          let assets: Asset[];
          try { assets=await api!.importFootageLink(link); }
          catch(mediaError) {
            try { await readDocument(link); assets=[]; }
            catch { throw mediaError; }
          }
          if(assets.length){
            const valid=assets.filter(a=>!a.error);
            if(!valid.length)throw new Error(assets[0].error || "Không đọc được footage.");
            await useAssets(valid);
          }
        } else {
          const assets=await api!.importFootageLink(link);
          const valid=assets.filter(a=>!a.error);
          if(!valid.length)throw new Error(assets[0]?.error || "Không đọc được footage.");
          await useAssets(valid);
        }
        knownLinks.add(link);
        await persist({...p,importedLinks:[...knownLinks]});
      } catch(error) { failures.push((error as Error).message); }
    };
    for(const file of localDocs) {
      try { await readDocument(file); } catch(error) { failures.push((error as Error).message); }
    }
    for(const link of source.links) await processLink(link);
    const tableSources = parseProjectSources((p.briefDocuments??[]).filter(doc=>doc.enabled)
      .flatMap(doc=>sheetPaths(doc.text)).join("\n"));
    const paths=[...new Set([...source.paths.filter(file=>!localDocs.includes(file)),...tableSources.paths])];
    if(paths.length){
      const scan=await api!.scanFootagePaths(paths);
      const known=new Set([...p.assets,...p.inactiveAssets??[]].map(a=>a.path.toLowerCase()));
      const files=scan.files.filter(file=>!known.has(file.toLowerCase()));
      scan.sources.filter(item=>!item.resolved && item.warning).forEach(item=>failures.push(item.input+" · "+item.warning));
      if(files.length){
        const assets=await api!.importScanned(scan.id,files);
        const valid=assets.filter(asset=>!asset.error);
        if(valid.length) await useAssets(valid);
        assets.filter(asset=>asset.error).forEach(asset=>failures.push(asset.name+" · "+asset.error));
      }
    }
    for(const link of tableSources.links)await processLink(link,true);
    if(failures.length)throw new Error("Có nguồn chưa đọc được. Kiểm tra link và đường dẫn trong Sheet.\n"+failures.join("\n"));
    return {project:p,request:source.text,sheet};
  }

  function chatHistory(result:NonNullable<Project["planChat"]>){
    const {turns,proposal,footageMode,memoryKey}=result;
    return {turns,proposal,footageMode,memoryKey};
  }
  async function chooseStock(request:string){
    const pending=project.pendingStock;
    const action=stockRequest(request,pending);
    if(!action)return {input:{...project,pendingStock:undefined,briefDraft:request}};
    const reply=async (message:string,waiting?:string)=>{
      const turns=[...(project.planChat?.turns??[]),{request,reply:message}].slice(-30);
      const next={...project,pendingStock:waiting,briefDraft:"",planChat:{...project.planChat,turns}};
      await api!.save(next);
      setProject(next);
    };
    if(action==="cancel"){await reply("Đã bỏ qua lựa chọn video. Bản dựng vẫn giữ nguyên.");return;}
    const rows=await api!.footageStock();
    const choice=stockChoices(request,rows);
    const candidates=action==="confirm"&&pending?stockChoices(pending,rows):choice;
    const selected=choice.direct?choice.items:action==="confirm"&&!candidates.missing&&candidates.items.length===1?candidates.items:undefined;
    if(!selected){
      if(!rows.some(r=>r.asset.kind==="video"&&!r.asset.error)){
        await reply("Kho chưa có video dùng được. Hãy thêm thư mục footage rồi gửi lại yêu cầu.");
        return;
      }
      const question=candidates.missing?"Không tìm thấy "+candidates.missing+". Bạn muốn dùng video nào?":
        candidates.items.length===1?"Bạn muốn dùng video "+candidates.items[0].asset.name+" chứa footage này luôn không?":
        "Bạn muốn dùng video nào trong kho? Chọn bên dưới hoặc nhắn mã video.";
      await reply(question,action==="confirm"?pending:request);
      return;
    }
    const files=selected.map(row=>row.asset);
    const available={...project,...addSources(project,files)};
    const paths=new Set(files.map(a=>a.path.toLowerCase()));
    const ids=new Set(available.assets.filter(a=>paths.has(a.path.toLowerCase())).map(a=>a.id));
    const scoped=selectSources(available,ids,true);
    const brief=pending&&pending!==request?pending+"\n"+request:request;
    return {input:{...scoped,pendingStock:undefined,briefDraft:brief},stock:true};
  }
  function discuss(reference?:string, pasted?:string,frame?:CoverScene){
    const request=(pasted ?? project.briefDraft)?.trim();
    if(!request)return;
    void run(async()=>{
      const previous=project.planChat?.turns.at(-1);
      const inThumbnailChat=!!previous&&(!!thumbnailRequest(previous.request)||previous.reply.includes("thumbnail"));
      const edit=thumbnailRequest(request,inThumbnailChat||!!project.thumbnail&&/^(?:chon|lay|dung|tim) canh\b/.test(searchKey(request)));
      if(edit){
        setNotice("Đang chỉnh thumbnail…");
        let thumbnail=project.thumbnail;
        let reply:string;
        try{
          if(!frame&&(edit.scene||edit.query!==undefined)){
            const result=await selectScene(api!,project,edit,request);
            if(result.choices)setThumbChoices(result.choices);
            frame=result.frame;
          }
          if(!frame&&(edit.scene||edit.query!==undefined)){
            reply="Chọn cảnh cho thumbnail bên dưới.";
          }else{
            const direction=!frame&&/\b(?:tao|gen|ve) (?:anh|hinh|nen|minh hoa)\b/.test(searchKey(request))?request:undefined;
            thumbnail=await chatThumbnail(api!,project,edit,request,{frame,direction});
            setThumbChoices(undefined);
            reply=frame?"Đã cập nhật thumbnail · "+frame.name:thumbnail.background===project.thumbnail?.background?
              "Đã sửa chữ thumbnail và giữ nguyên nền.":"Đã cập nhật thumbnail · "+thumbnail.source;
          }
        }catch(e){
          reply="Chưa thể sửa thumbnail. "+(e as Error).message.replace(/^Error invoking remote method .*?Error: /,"");
        }
        const turns=[...(project.planChat?.turns??[]),{request,reply}].slice(-30);
        const next={...project,thumbnail,briefDraft:"",planChat:{...project.planChat,turns}};
        await api!.save(next);
        setProject(next);
        setNotice("");
        return;
      }
      const selection=await chooseStock(request);
      if(!selection)return;
      const {input,stock}=selection;
      if(!stock){await api!.save(input);setProject(input);}
      const prepared=await prepareInputs(input,input.briefDraft,setProject);
      let p=prepared.project;
      const newSheet=!!p.planChat?.proposal && p.planChat.proposal!==project.planChat?.proposal;
      if(prepared.sheet&&!newSheet&&!prepared.request&&p.beats.length&&p.briefDocuments?.every(d=>project.briefDocuments?.some(old=>old.text===d.text))){
        const current={...p,briefDraft:""};
        setProject(current);
        setTab(1);
        await prepareAudio(current,setProject);
        setNotice("Đã cập nhật bản dựng từ Sheet.");
        return;
      }
      const last=p.planChat?.turns.at(-1);
      const post=publicationRequest(prepared.request,last?.reply.startsWith("Có nhiều giá trị trong các cột")?last.request:undefined);
      if(post&&!stock){
        const docs=(p.briefDocuments??[]).filter(d=>d.enabled&&d.text.includes("\t"));
        const matches=docs.map(d=>sheetPublication(d.text,post)).filter(Boolean);
        const match=matches[0];
        let reply:string;
        if(!docs.length)reply="Hãy gửi file Excel, CSV hoặc link Google Sheets có tiêu đề và mô tả.";
        else if(matches.length>1)reply="Có nhiều bảng khớp. Hãy bật riêng bảng kịch bản bạn muốn dùng.";
        else if(!match)reply="Chưa tìm thấy nội dung. Hãy chỉ rõ cột tiêu đề, cột mô tả và dòng cần lấy.";
        else if("ambiguous" in match)reply="Có nhiều giá trị trong các cột này. Bạn muốn lấy dòng nào? Ví dụ: dòng 3.";
        else if("invalid" in match)reply="Tiêu đề cần nằm trên một dòng, tối đa 160 ký tự. Mô tả tối đa 5.000 ký tự.";
        else if((post.title!==undefined&&!match.fields.postTitle)||(post.description!==undefined&&!match.fields.postDescription))
          reply="Một trong các cột bạn chỉ định đang trống. Hãy kiểm tra lại cột và dòng.";
        else{
          p={...p,...match.fields,output:undefined};
          reply="Đã lấy "+(match.fields.postTitle&&match.fields.postDescription?"tiêu đề và mô tả":match.fields.postTitle?"tiêu đề":"mô tả")+" từ kịch bản. Bạn có thể xem trong Xuất video.";
        }
        const turns=[...(p.planChat?.turns??[]),{request:prepared.request,reply}].slice(-30);
        const next={...p,briefDraft:"",planChat:{...p.planChat,turns}};
        await api!.save(next);
        setProject(next);
        if(newSheet)await assemble(next,false,true);
        return;
      }
      if(newSheet){
        const next={...p,briefDraft:"",pendingStock:undefined};
        await assemble(next,false,true);
        return;
      }
      const projectFootage=wantsProjectFootage(prepared.request);
      const needsAnalysis=(stock||wantsFootage(prepared.request)) && p.assets.some(a=>!a.error&&!a.placeholder);
      if (needsAnalysis) {
        p=await api!.analyze(p,!stock);
        if(!stock)setProject(p);
      }
      const prompt=stock?"Dựng theo footage đã chọn trong dự án. "+prepared.request:
        prepared.request || (!p.planChat?.proposal && p.briefDocuments?.length ? "Lập đề xuất kịch bản và các phân đoạn dựa trên tài liệu vừa nhập." : "");
      const result=prompt ? await api!.discussPlan(p,prompt,reference) : undefined;
      const planChat=result ? chatHistory(result) : p.planChat;
      const next={...(stock?project:p),pendingStock:undefined,planChat,briefDraft:""};
      await api!.save(next);
      setProject(next);
      if(planChat?.proposal && result?.intent==="plan"){
        const scoped=stock?{...p,planChat,briefDraft:""}:projectFootage?{...next,projectSourcesOnly:true,allowStockFallback:false}:next;
        await assemble(scoped,needsAnalysis,prepared.sheet);
      }else if(!prompt)setNotice("Đã đọc nguồn.");
    });
  }
  async function assemble(input:Project,analyzed=false,fromSheet=false){
    const proposal=input.planChat?.proposal;
    if(!proposal)return;
    let next:Project={...input,duration:proposal.duration,ratio:proposal.ratio,scenePlan:proposal.rows,
      beats:[],voicePath:undefined,voiceDurationMs:undefined,voiceSignature:undefined,captionCues:undefined,
      englishSubtitles:undefined,output:undefined,outputNotice:undefined,useFootagePlaceholders:true,
      planChat:proposal.picks?input.planChat:{turns:input.planChat?.turns??[]}};
    if(!analyzed && next.assets.some(a=>!a.error&&!a.placeholder)){
      setNotice("Đang phân tích footage…");
      next=await api!.analyze(next,false);
    }
    setNotice("Đang lắp phân cảnh…");
    let built=await api!.applyPlan(next);
    setProject(built);
    setProjects(previous=>[built,...previous.filter(item=>item.id!==built.id)]);
    let notice="Đã lắp "+built.beats.length+" cảnh.";
    if(fromSheet){
      setTab(1);
      built=await prepareAudio(built,setProject);
      notice+=" Đã tạo voice và căn thời lượng.";
      const missing=built.beats.flatMap((beat,i)=>beat.placeholderFor?[i+1]:[]);
      if(missing.length)notice+=" Cảnh "+missing.join(", ")+" đang dùng ảnh giữ chỗ.";
    }
    if(built.thumbnail){setNotice(notice+" Đã giữ thumbnail hiện tại.");return;}
    setNotice(notice+" Đang tạo thumbnail…");
    try{
      const thumbnail=await chatThumbnail(api!,built);
      const ready={...built,thumbnail};
      await api!.save(ready);
      setProject(ready);
      setProjects(previous=>[ready,...previous.filter(item=>item.id!==ready.id)]);
      setNotice(notice+" Đã tạo thumbnail. Nhắn trong chat để chỉnh.");
    }catch(e){
      setNotice(notice+" Chưa tạo được thumbnail. "+(e as Error).message.replace(/^Error invoking remote method .*?Error: /,""));
    }
  }
  async function prepareAudio(p:Project,keep:(next:Project)=>void){
    if(!p.voicePath||p.voiceSignature!==voiceSignature(p)){
      setNotice("Đang tạo voice và căn phân cảnh…");
      p=await api!.voice(p);
      keep(p);
    }
    const translated=p.englishSubtitles?.voicePath===p.voicePath?p.englishSubtitles?.groups:undefined;
    const groups=narrationGroups(p.beats);
    const supplied=groups.flatMap((group,index)=>{
      if(!group.caption.trim()||!p.scenePlan?.[index]?.caption?.trim()||translated?.some(entry=>entry.index===index))return [];
      const first=p.captionCues?.[group.i],last=p.captionCues?.[group.last];
      if(!first||!last)return [];
      return [{index,voice:group.voice.trim(),cues:[{startMs:first.startMs,endMs:last.endMs,text:group.caption}]}];
    });
    if(supplied.length&&p.voicePath){
      p={...p,englishSubtitles:{voicePath:p.voicePath,groups:[...translated??[],...supplied]}};
      await api!.save(p);
      keep(p);
    }
    const pending=groups.flatMap((group,index)=>
      group.voice.trim()&&![...translated??[],...supplied].some(entry=>entry.index===index&&entry.voice===group.voice.trim())?[group.i]:[]);
    if(pending.length){
      setNotice("Đang căn phụ đề theo giọng đọc…");
      p=await api!.translateCaptions(p,pending);
      keep(p);
    }
    return p;
  }
  async function generate(input = project, exportReviewed = false) {
    await run(async () => {
      let p: Project = exportReviewed ? input : {
        ...input,
        useFootagePlaceholders: true,
        backgroundFill: "blur",
        soundEnabled: true,
        transition: "auto",
        beatSync: true,
        beats: input.beats.map(beat => ({...beat, usePlaceholder: undefined})),
      };
      const toCapCut = p.exportMode !== "mp4";
      const keep = (next: Project) => {
        p = next;
        setProject(next);
        setProjects(previous=>[next,...previous.filter(item=>item.id!==next.id)]);
      };
      let fromSheet=false;
      if (!exportReviewed && p.briefDraft?.trim()) {
        const prepared=await prepareInputs(project,p.briefDraft,setProject);
        fromSheet=prepared.sheet;
        const {assets,inactiveAssets,briefDocuments,importedLinks,projectSourcesOnly,allowStockFallback,postTitle,postDescription}=prepared.project;
        p={...p,assets,inactiveAssets,briefDocuments,importedLinks,projectSourcesOnly,allowStockFallback,postTitle,postDescription,
          briefDraft:prepared.request,planChat:input===project?prepared.project.planChat:p.planChat};
      }
      if (!p.beats.length && !p.scenePlan?.length && !p.scriptInput?.trim() && !p.planChat?.proposal) {
        const brief = p.briefDraft?.trim() || (fromSheet?"Lập phân cảnh từ nội dung Sheet vừa nhập.":p.title.trim());
        if (!brief) { backToChat(); throw new Error("Nhập brief hoặc lời Việt để bắt đầu dựng video."); }
        setNotice("Đang lên kịch bản…");
        const result = await api!.discussPlan(p,brief);
        const planChat=chatHistory(result);
        keep({...p,planChat,briefDraft:""});
        await api!.save(p);
        setTab(0);
        if(result.intent!=="plan")return;
      }
      if(!exportReviewed && p.planChat?.proposal){
        await assemble(p,false,fromSheet||!!p.briefDocuments?.some(doc=>doc.enabled&&doc.source?.includes("/spreadsheets/")));
        return;
      }
      if(toCapCut && !await api!.capCutRoot(true)) {
        setTab(0);
        return;
      }
      if (!exportReviewed && p.assets.some(a=>!a.error&&!a.placeholder)) {
        setNotice("Đang tự phân tích footage và dùng lại kết quả đã lưu…");
        try {
          const analyzed=await api!.analyze(p,!!p.beats.length);
          if(p.beats.length)keep(analyzed);
          else p=analyzed;
        }
        catch(error) { setTab(0); throw error; }
      }
      if(!p.beats.length){
        setNotice("Đang xây phân cảnh và điền footage…");
        keep(await api!.applyPlan(p));
      } else if (!exportReviewed && p.beats.some(beat=>!beat.review?.angles &&
        (beat.missingFootage || beat.placeholderFor || !p.assets.some(asset=>asset.id===beat.assetId && !asset.error && !asset.placeholder)))) {
        keep((await api!.fillMissingScenes(p)).project);
      }
      const placeholders = p.beats.flatMap((beat,index)=>beat.placeholderFor && !beat.review?.angles ? [index+1] : []);
      const footageNote = placeholders.length ? " Dùng placeholder cho cảnh "+placeholders.join(", ")+". " : " ";
      setTab(2);
      p=await prepareAudio(p,keep);
      if (toCapCut) {
        const folder = await api!.exportCapCut(p);
        setCapcutPath(folder);
        setNotice(`Đã xuất draft CapCut vào ${folder}.${footageNote}`.trim());
        setTab(2);
        return;
      }
      keep(await api!.render(p,true));
      setNotice(((p.outputNotice || "Đã xuất MP4 vào thư mục Downloads.")+footageNote).trim());
      setTab(2);
    });
  }
  const validAssets = project.assets.filter((a) => !a.error && !a.placeholder);
  const revising=wantsFootage(project.briefDraft||"")||!!project.planChat?.footageMode;

  function backToChat(){
    setTab(0);
    requestAnimationFrame(()=>{
      const input=document.querySelector<HTMLTextAreaElement>(".brief-request");
      input?.focus({preventScroll:true});
      input?.scrollIntoView({block:"center"});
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
      setNotice(message);
    }finally{setBusy(false);}
  }
  const hasVoice =
    project.voicePath && project.voiceSignature === voiceSignature(project);
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-logo" src={new URL("./assets/hbg-sidebar-logo.png", import.meta.url).href} alt="The HBG Shorts Studio" />
        </div>
        <div className="workspace-label">
          WORKSPACE <span>V{version}</span>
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
          <button disabled={busy} className={view==="publishing"?"active":""} onClick={()=>setView("publishing")}><Upload size={18}/>Đăng video</button>
          <button disabled={busy} className={view==="library"?"active":""} onClick={()=>setView("library")}><Film size={18}/>Thư viện mã cảnh</button>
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
          <button onClick={() => setFeedback({ kind: "bug", step: view === "editor" ? tabs[tab] : "Workspace", error })}>
            <MessageSquarePlus size={18} />
            Báo lỗi / Đề xuất tính năng
          </button>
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
                : view === "publishing" ? "Đăng video" : view === "stock" ? "Kho footage" : view === "library" ? "Thư viện mã cảnh" : "Video mới"}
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
          {view==="publishing" ? <PublishingView key={configRevision}/> : view==="stock" ? <StockView project={project} add={assets=>{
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
                    {i < tabs.length-1 && <div className="step-line" />}
                  </React.Fragment>
                ))}
              </div>
              {error && (
                <div role="alert" className="alert error">
                  <span>{error}</span>
                  <button type="button" className="secondary feedback-report-error"
                    onClick={() => setFeedback({ kind: "bug", step: tabs[tab], error })}>Báo lỗi</button>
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
                          <PlanChatPanel key={project.id} project={project} projects={projects}
                            choices={thumbChoices?.projectId===project.id?thumbChoices:undefined}
                            choose={frame=>discuss(undefined,thumbChoices?.request,frame)}
                            change={patch=>setProject(p=>p.id===project.id?{...p,...patch}:p)} send={discuss}/>
                            <div className="missing-footage-actions">
                              <ProjectSources project={project} busy={busy||backendBusy} apply={applySources}/>
                              <button type="button" className="secondary" onClick={()=>run(async()=>{
                                const assets=await api!.importFootage();
                                if(assets.length)update({...addSources(project,assets),projectSourcesOnly:true,allowStockFallback:false});
                              })}><FolderOpen size={16}/>Thêm thư mục footage</button>
                              {(project.planChat?.proposal||project.beats.length>0||project.scriptInput?.trim())&&<button type="button" className="primary" disabled={busy || backendBusy} onClick={()=>generate()}>
                                <Sparkles size={16}/>{project.planChat?.proposal?"Lắp cảnh":project.beats.length?"Xuất "+(project.exportMode==="mp4"?"MP4":"CapCut"):"Bắt đầu dựng"}
                              </button>}
                            </div>
                          {project.sceneGuide && !project.scenePlan?.length && <>                          <label>Phân cảnh cần tìm (mỗi dòng một loại)
                            <textarea rows={4} maxLength={4000} disabled={busy} value={project.sceneGuide || ""} onChange={e => update({sceneGuide: e.target.value})} placeholder={"Setup sân khấu: kỹ thuật viên lắp đèn, kéo dây hoặc thử mic trước giờ diễn\nDiễn giả trình bày\nVận hành thiết bị: thao tác trên bàn điều khiển"} />
                            <small>Có thể để trống để AI tự phân loại. Sau khi đổi mô tả, chạy Phân tích footage để đối chiếu lại.</small>
                          </label></>}
                        </section>
                      </>
                    )}
                    {tab === 1 && <>
                      {hasVoice&&<div className="info-note" style={{flexDirection:"column",gap:10}}>
                        <strong>Giọng đọc · {seconds(project.voiceDurationMs||0)}</strong>
                        <audio controls preload="metadata" aria-label="Nghe lại giọng đọc" src={media(project.voicePath)} style={{width:"100%"}}/>
                      </div>}
                      {project.beats.length>0&&!hasVoice&&<button type="button" className="primary" onClick={()=>run(async()=>{
                        await prepareAudio(project,setProject);
                        setNotice("Đã tạo voice và căn phân cảnh.");
                      })}>Tạo voice</button>}
                      <details className="project-settings-section">
                        <summary>Phân cảnh · {project.beats.length} cảnh</summary>
                      <section className="card">
                        <div className="section-heading">
                          <div className="section-icon">
                            <Subtitles size={20} />
                          </div>
                          <div>
                            <h2>Phân cảnh</h2>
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
                        </div>
                        {project.beats.some(b=>b.placeholderFor || b.missingFootage || !b.assetId) && <div className="info-note">
                          Cảnh thiếu footage: {project.beats.flatMap((b,i)=>b.placeholderFor || b.missingFootage || !b.assetId ? [i+1] : []).join(", ")}. App tự dùng ảnh giữ chỗ cho những cảnh này.
                        </div>}
                        {!project.beats.length ? (
                          <div className="empty-state">
                            <Subtitles size={38} />
                            <h3>Chưa có cảnh</h3>
                            <p>
                              Dán link Google Sheets ở bước Nhập Sheet để tự dựng.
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

                              <label>
                                {speech[i].i === i ? "Lời đọc tiếng Việt" : `Lời đọc chung với cảnh ${speech[i].i+1}`}
                                <textarea rows={3} value={speech[i].voice}
                                  onChange={e=>update({beats:editNarration(project.beats,speech[i],"voice",e.target.value)})}/>
                              </label>
                              {hasVoice && speech[i].i===i && (() => {
                                const group=speech[i];
                                const index=groups.indexOf(group);
                                const subtitle=timedSubtitleGroup(project,index,group);
                                if(!subtitle?.cues.length)return group.caption && <label>Phụ đề tiếng Anh
                                  <textarea rows={3} value={group.caption}
                                    onChange={e=>update({beats:editNarration(project.beats,group,"caption",e.target.value)})}/>
                                </label>;
                                return <div className="timed-subtitles">
                                  <strong>Phụ đề tiếng Anh</strong>
                                  {subtitle.cues.map((cue,j)=><label key={j}>
                                    Phụ đề {j+1} · {(cue.startMs/1000).toFixed(2)}–{(cue.endMs/1000).toFixed(2)} giây
                                    <textarea rows={2} maxLength={2000} value={cue.text} onChange={e=>{
                                      const timing=project.englishSubtitles!;
                                      const cues=subtitle.cues.map((item,k)=>k===j?{...item,text:e.target.value}:item);
                                      update({
                                        englishSubtitles:{...timing,groups:timing.groups.map(item=>item===subtitle?{...item,cues}:item)},
                                        beats:editNarration(project.beats,group,"caption",cues.map(item=>item.text).join(" ").slice(0,20000)),
                                      });
                                    }}/>
                                  </label>)}
                                </div>;
                              })()}
                            </div>
                                </div>
                              </div>
                          ))
                        )}
                        {project.flags.map((f, i) => (
                          <div key={i} className="info-note">
                            {f}
                          </div>
                        ))}
                      </section>
                      </details>
                      <details className="project-settings-section">
                        <summary>Footage · {validAssets.length} file</summary>
                      <section className="card">
                        {!!validAssets.length && <FootageAnalyzer onBackToChat={revising?backToChat:undefined} library={library} api={api} project={project} busy={busy} />}
                        {!validAssets.length && <div className="empty-state">
                          <FolderOpen size={38} />
                          <h3>Dự án sẽ tự tìm trong kho footage</h3><p>Chỉ các file khớp cảnh mới được thêm vào dự án. Không cần nhập trước.</p>

                        </div>}
                        {project.assets.some(a => a.error) && <div className="alert error">
                          {project.assets.filter(a => a.error).map(a => <p key={a.id}>{a.name}: {a.error}</p>)}
                        </div>}
                      </section>
                      </details>
                    <SceneReviewPanel key={project.id} project={project} api={api}
                      busy={busy || backendBusy} run={run} apply={next=>{
                        setProject(next);
                        setProjects(previous=>[next,...previous.filter(item=>item.id!==next.id)]);
                        setNotice("Đã áp dụng nhận xét cho cảnh đã chọn.");
                      }} exportVideo={()=>generate(project,true)}/>
                    </>}
                    {tab === 2 && (
                      <section className="card">
                        <div className="section-heading">
                          <div className="section-icon">
                            <Download size={20} />
                          </div>
                          <div>
                            <h2>Sẵn sàng chia sẻ câu chuyện</h2>
                            <p>
                              Xuất bản dựng sang CapCut hoặc MP4.
                            </p>
                          </div>
                        </div>
                        {hasVoice && <div className="info-note" style={{flexDirection:"column",gap:10}}>
                          <strong>Nghe lại voice · {seconds(project.voiceDurationMs || 0)} · Tổng video {seconds(Math.round(project.duration*1000))}</strong>
                          <audio controls preload="metadata" aria-label="Nghe lại giọng đọc trước khi xuất" src={media(project.voicePath)} style={{width:"100%"}} />
                        </div>}
                        {project.beats.some(b=>b.placeholderFor && !b.review?.angles) && <div className="info-note">
                          Cảnh thiếu footage đang dùng ảnh giữ chỗ: {project.beats.flatMap((b,i)=>b.placeholderFor && !b.review?.angles?[i+1]:[]).join(", ")}.
                        </div>}
                        {!!project.beats.length && <button type="button" className="primary" disabled={busy || backendBusy} onClick={()=>generate(project,true)}>
                          Xuất {project.exportMode==="mp4"?"MP4":"CapCut"}
                        </button>}
                        <ThumbnailStudio key={project.id} project={project} run={run} apply={patch=>setProject(prev=>({...prev,...patch}))}/>
                        <PublishPanel key={"post-"+project.id} p={project} run={run} edit={patch=>setProject(prev=>({...prev,...patch}))}/>
                        <div className="export-actions">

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
                          onClick={() => setTab(tab-1)}
                        >
                          <ArrowLeft size={16} />
                          Quay lại
                        </button>
                      )}
                      {tab===1 && project.beats.length>0 && (
                        <button
                          className="primary"
                          onClick={() => setTab(tab+1)}
                        >
                          Xuất video
                          <ArrowRight size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {tab === tabs.length - 1 && !hasVoice && !!project.beats.length && <p className="muted">Video sẽ theo thời lượng giọng đọc gốc và outro. Tạo bản thu mới có thể phát sinh phí ElevenLabs.</p>}
              </div>
            </>
          )}
          <footer>
            CRAFTED FOR THE HBG OFFICIAL{" "}
            <span>Ý tưởng tốt. Câu chuyện hay.</span>
          </footer>
        </main>
      </div>
      {feedback && <FeedbackDialog {...feedback} close={() => setFeedback(undefined)} />}
      {settingsOpen && (
        <SettingsModal
          status={status}
          project={project}
          restored={async profile=>{
            update(profile);
            setCatalog(await api!.sceneCatalog());
            setConfigRevision(n=>n+1);
          }}
          close={() => setSettingsOpen(false)}
          saved={(s) => {
            setStatus(s);
            setNotice("Đã lưu cấu hình.");
          }}
          busy={busy}
        >
          <details className="project-settings-section project-appearance">
            <summary>Logo, outro và tỉ lệ khung hình</summary>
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

        <h2 id="ratio-heading">Tỉ lệ khung hình</h2>
            <div className="ratios" role="group" aria-labelledby="ratio-heading">
              {(["9:16", "1:1", "16:9"] as const).map((r) => (
                <button
                  type="button"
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
          </details>
          <details className="project-settings-section">
            <summary>Cách xuất video · {project.exportMode==="mp4"?"MP4":"CapCut"}</summary>
            <label>Định dạng đầu ra
              <select value={project.exportMode || "capcut"} onChange={e=>update({exportMode:e.target.value==="mp4"?"mp4":"capcut"})}>
                <option value="capcut">Draft CapCut mới</option>
                <option value="mp4">Video MP4</option>
              </select>
            </label>
            {project.exportMode==="mp4" ? <p className="muted">MP4 được lưu vào thư mục Downloads.</p> : <CapCutDestination key={configRevision}/>}
          </details>
        </SettingsModal>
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
  project, restored,
  children,
  status,
  close,
  saved,
  busy,
}: {
  project:Project;
  restored:(profile:Partial<Project>)=>Promise<void>;
  children?: React.ReactNode;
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
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [waitingForDrive,setWaitingForDrive]=useState(false);
  useEffect(()=>api?.onGoogleLogin?.(setWaitingForDrive),[]);
  useEffect(()=>{void api?.googleBrief("status").then(setDriveConnected).catch(()=>{});},[]);
  const [password,setPassword]=useState("");
  const [revision,setRevision]=useState(0);
  const [advanced,setAdvanced]=useState(false);
  async function transferConfig(action: "export" | "import" | "sync" | "push" | "pull" | "stop" | "check") {
    setSyncing(action==="sync");
    setSaving(true); setError(""); setConfigNotice("");
    try {
      if (!api?.exportSettings || !api?.importSettings) throw new Error("Hãy đóng và mở lại ứng dụng để nạp chức năng config.");
      if (action === "export") {
        const file = await api.exportSettings(form,password,project,cloudUrl);
        if (file) {setPassword("");setConfigNotice(`Đã xuất cấu hình: ${file}`);}
      } else {
        const driveAction=action==="push"||action==="pull"||action==="stop"||action==="check";
        if(action==="check"&&(form.openaiKey||form.elevenKey||form.geminiKey||form.model!==status?.model||
          form.voiceId!==status?.voiceId||form.voiceModel!==status?.voiceModel||form.geminiModel!==status?.geminiModel||
          JSON.stringify(form.reuse)!==JSON.stringify(status?.reuse??defaultReuse))){
          throw new Error("Bạn đang chỉnh cấu hình. Lưu hoặc đóng cài đặt trước khi nhận bản mới từ Drive.");
        }
        const next:ConfigImport|undefined = action==="check"?await api.driveSettings("check"):
          driveAction?await api.driveSettings(action,project,form):
          action==="sync"?await api.syncSettings(cloudUrl):await api.importSettings(password);
        if(action==="check"&&!next)setConfigNotice("Cấu hình Drive đã là bản mới nhất.");
        if (next) {
          saved(next);
          if(driveAction){
            setDriveConnected(await api.googleBrief("status"));
            if(action==="stop"){setConfigNotice("Đã dừng đồng bộ trên máy này.");return;}
          }
          if(action==="import")setPassword("");
          if(next.preferences){
            await restored(next.preferences);
            if(action!=="check")setRevision(n=>n+1);
            setCloudUrl(next.cloudSource??"");
          }
          setForm({ reuse: next.reuse ?? defaultReuse, geminiKey: "", openaiKey: "", elevenKey: "", geminiModel: next.geminiModel, model: next.model, voiceId: next.voiceId, voiceModel: next.voiceModel });
          setSyncTime(next.syncedAt??"");
          const skipped=next.skipped;
          const message=action==="push"?"Đã tải cấu hình lên Drive. Các máy khác dùng cùng tài khoản Google để nhận.":
            action==="check"?"Đã nhận cấu hình mới từ Google Drive.":
            action==="pull"?"Đã nhận cấu hình. Bấm Kiểm tra cập nhật để nhận các bản mới.":
            action==="sync"?"Đã đồng bộ và lưu cấu hình. Các khóa API trên máy được giữ nguyên.":"Đã nhập và lưu cấu hình.";
          setConfigNotice(message+(skipped?.length?" Giữ nguyên mục chưa có trên máy: "+skipped.join(", ")+".":""));
        }
      }
    } catch (e) { setError((e as Error).message.replace(/^Error invoking remote method .*?Error: /,"")); }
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
        {waitingForDrive&&<div className="drive-wait" role="status">
          <span>Hoàn tất đăng nhập trong trình duyệt. Nếu đã đóng cửa sổ, hãy hủy và thử lại.</span>
          <button type="button" className="secondary" onClick={async()=>{
            try{
              if(await api!.cancelGoogleLogin())setConfigNotice("Đã hủy đăng nhập. Bấm lại để mở trình duyệt.");
            }catch(e){setError((e as Error).message);}
          }}>Hủy đăng nhập</button>
        </div>}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            setError("");
            try {
              if (!api) throw new Error("Cần mở ứng dụng Electron.");
              const next=await api.saveSettings(form,project);
              if(!next)return;
              saved(next);
              close();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setSaving(false);
            }
          }}
        >
          <fieldset disabled={busy || saving}>
            <div className="config-transfer settings-profile">
              <strong>Cấu hình Google Drive</strong>
              {status?.driveConfig?<small>
                {status.driveConfig.publisher?"Máy chính":"Máy nhận"} · Đồng bộ lần cuối {new Date(status.driveConfig.updated).toLocaleString("vi-VN")}
              </small>:<>
                <small>Dùng tài khoản Google của máy chính để nhận cấu hình.</small>
                <button type="button" className="primary"
                  onClick={()=>transferConfig("pull")}><Download size={16}/>Nhận cấu hình</button>
              </>}
              {configNotice&&<p role="status">{configNotice}</p>}
              {error&&<div role="alert" className="alert error">{error}</div>}
            </div>
            <AppUpdates key={revision} advanced={advanced} checkDrive={status?.driveConfig?()=>transferConfig("check"):undefined}/>
            <details className="settings-advanced" onToggle={e=>setAdvanced(e.currentTarget.open)}>
              <summary>Cài đặt nâng cao</summary>
              <details className="project-settings-section">
                <summary>Quản lý cấu hình Drive</summary>
                {status?.driveConfig&&<button type="button" className="text-button"
                  onClick={()=>transferConfig("stop")}>Dừng đồng bộ</button>}
                <button type="button" className="secondary"
                  onClick={()=>transferConfig("push")}><Upload size={16}/>Tải lên Drive</button>
                <small>Máy chính cập nhật file Drive khi bấm Lưu cấu hình.</small>
              </details>
              <details className="project-settings-section">
                <summary>Nhập và xuất file cấu hình</summary>
                <label>Mật khẩu mã hóa
                  <input type="password" autoComplete="off" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Tối thiểu 8 ký tự"/>
                </label>
                <small>Để trống khi xuất để bỏ qua khóa. Khi nhập file có khóa, dùng cùng mật khẩu.</small>
              <div className="export-actions">
                <button type="button" className="secondary" onClick={() => transferConfig("export")}><Download size={16} /> Xuất config</button>
                <button type="button" className="secondary" onClick={() => transferConfig("import")}><Upload size={16} /> Nhập config</button>
              </div>
              </details>
              <details className="cloud-config">
                <summary>Đồng bộ thiết lập từ Google Docs hoặc JSON</summary>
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
              </details>
              {children}
            <ReuseRules value={form.reuse} update={patch=>setForm(prev=>({...prev,reuse:{...prev.reuse,...patch}}))}/>
            <div className="export-actions settings-drive-actions">
              <button type="button" className="secondary" disabled={driveConnecting} onClick={async()=>{
                if(!api)return;
                setDriveConnecting(true);
                try {
                  const connected=await api.googleBrief(driveConnected?"disconnect":"connect");
                  setDriveConnected(connected);
                  setConfigNotice(connected?"Đã kết nối Google Drive.":"Đã ngắt kết nối Google Drive.");
                } catch(error) { setConfigNotice((error as Error).message); }
                finally { setDriveConnecting(false); }
              }}>{driveConnecting?"Đang kết nối…":driveConnected?"Ngắt kết nối Google Drive":"Kết nối Google Drive"}</button>
            </div>
            <details className="project-settings-section">
              <summary>API và giọng đọc</summary>
            <label>
              OpenAI API key{" "}
              <span className="configured">
                {status?.openaiConfigured ? "Đã cấu hình" : "Chưa cấu hình"}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                value={form.openaiKey}
                onChange={(e) => {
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
                type="password"
                autoComplete="new-password"
                value={form.elevenKey}
                onChange={(e) => {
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
            </details>
            <button type="submit" className="primary">
              {saving ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Save size={17} />
              )}
              Lưu cấu hình
            </button>
            </details>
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

