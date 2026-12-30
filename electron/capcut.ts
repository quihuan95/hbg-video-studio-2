import {writePost} from "./publication";
import {visualProject} from "../shared/scene-review";
import {publication,postFileName} from "../shared/publication";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { writeSounds } from "./soundtrack";
import { capcutTimeline } from "./capcut-timeline";
import { validateTimeline } from "../shared/video";
import type { Project } from "../shared/types";

export async function exportCapCut(p: Project, destination: string, cover?:string): Promise<string> {
  if (!path.isAbsolute(destination.trim())) throw new Error("Hãy nhập đường dẫn tuyệt đối đến thư mục draft CapCut.");
  const target = path.resolve(destination.trim());
  for (const name of ["draft_content.json", "draft_meta_info.json"]) {
    try { await fs.access(path.join(target, name)); }
    catch { throw new Error(`Thư mục draft không hợp lệ: thiếu ${name}. Hãy chọn thư mục dự án CapCut, không phải thư mục chứa tất cả dự án.`); }
  }
  validateTimeline(p, !!p.voicePath);
  const contentPath = path.join(target, "draft_content.json");
  const metaPath = path.join(target, "draft_meta_info.json");
  const original = await fs.readFile(contentPath, "utf8");
  const originalMeta = await fs.readFile(metaPath, "utf8");
  let draft = JSON.parse(original);
  const meta = JSON.parse(originalMeta);
  const backup = path.join(target, "hbg-backups", `${Date.now()}-${randomUUID()}`);
  await fs.mkdir(backup, { recursive: true });
  await fs.writeFile(path.join(backup, "draft_content.json"), original);
  await fs.writeFile(path.join(backup, "draft_meta_info.json"), originalMeta);
  const {paths,sounds} = await copyMedia(p, target);
  draft=capcutTimeline(draft,p,paths,sounds);
  const timelinePath=path.join(target,"Timelines",draft.id,"draft_content.json");
  const relative=path.relative(target,timelinePath);
  if(relative.startsWith("..") || path.isAbsolute(relative))throw new Error("Draft ID không hợp lệ.");
  let originalTimeline: string | undefined;
  try { originalTimeline=await fs.readFile(timelinePath,"utf8"); } catch(e) { if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e; }
  if(originalTimeline)await fs.writeFile(path.join(backup,"timeline_content.json"),originalTimeline);
  const preview=await writePost(p,cover,target,"draft_cover");
  if(preview)meta.draft_cover=preview.replace(/\\/g,"/");
  meta.tm_duration = draft.duration;
  meta.tm_draft_modified = Date.now() * 1000;
  try {
    await fs.writeFile(contentPath, JSON.stringify(draft));
    await fs.writeFile(metaPath, JSON.stringify(meta));
    if(originalTimeline)await fs.writeFile(timelinePath,JSON.stringify(draft));
  } catch (error) {
    if(originalTimeline)await fs.writeFile(timelinePath,originalTimeline);
    await fs.writeFile(contentPath, original);
    await fs.writeFile(metaPath, originalMeta);
    throw error;
  }
  return target;
}

async function copyMedia(p: Project, target: string) {
  const mediaDir = path.join(target, "Resources", "hbg");
  await fs.mkdir(mediaDir, { recursive: true });
  const paths = new Map<string,string>();
  const sources = [...new Set([...visualProject(p).beats.map(b=>p.assets.find(a=>a.id===b.assetId)!.path), p.voicePath,p.logo,p.outro].filter((x): x is string=>!!x))];
  for(const source of sources) {
    const dest=path.join(mediaDir, randomUUID()+path.extname(source));
    await fs.copyFile(source,dest); paths.set(source,dest);
  }
  const sounds=await writeSounds(p,path.join(mediaDir,randomUUID()),false);
  for(const clip of sounds)paths.set(clip.file,clip.file);
  return {paths,sounds};
}

export async function createCapCut(p: Project, root: string, cover?:string,exportName?:string): Promise<string> {
  validateTimeline(p, !!p.voicePath);
  await fs.access(root);
  const id = randomUUID().toUpperCase();
  const name=exportName&&path.basename(exportName)===exportName&&exportName.startsWith("HBG - ")&&
    !await fs.stat(path.join(root,exportName)).catch(()=>null)?exportName:postFileName(publication(p).title,id);
  const target = path.join(root, name);
  const timelineDir = path.join(target, "Timelines", id);
  const indexPath = path.join(root, "root_meta_info.json");
  const indexTemp = path.join(root, `.${id}.tmp`);
  const timestamp = Date.now() * 1000;
  const portable = (value: string) => value.replace(/\\/g, "/");
  const write = (file: string, value: unknown) => fs.writeFile(file, JSON.stringify(value));
  await fs.mkdir(target);
  try {
    await fs.mkdir(timelineDir, {recursive: true});
    const {paths,sounds} = await copyMedia(p, target);
    const draft = capcutTimeline({id, name, version: 360000, new_version: "193.0.0", platform: {os: "windows", app_id: 359289}}, p, paths,sounds);
    const preview=await writePost(p,cover,target,"draft_cover");
    const meta = {draft_id: id, draft_name: name, draft_root_path: portable(root), draft_fold_path: portable(target),
      draft_cover: portable(preview), draft_materials: [], draft_materials_copied_info: [], tm_duration: draft.duration,
      tm_draft_create: timestamp, tm_draft_modified: timestamp};
    await write(path.join(target, "draft_content.json"), draft);
    await write(path.join(target, "draft_meta_info.json"), meta);
    await write(path.join(timelineDir, "draft_content.json"), draft);
    const timelineName = "Dòng thời gian 01";
    await write(path.join(target, "Timelines", "project.json"), {id: randomUUID(), version: 0, main_timeline_id: id,
      create_time: timestamp, update_time: timestamp, timelines: [{id, name: timelineName, create_time: timestamp, update_time: timestamp, is_marked_delete: false}]});
    await write(path.join(target, "timeline_layout.json"), {layoutOrientation: 1, dockItems: [{dockIndex: 0, ratio: 1, timelineIds: [id], timelineNames: [timelineName]}]});
    const lockPath = path.join(root, ".hbg-index.lock");
    const lock = await fs.open(lockPath, "wx");
    try {
      const readIndex = () => fs.readFile(indexPath, "utf8").catch(error => {
        if (error.code === "ENOENT") return "";
        throw error;
      });
      const before = await readIndex();
      const index = before ? JSON.parse(before) : {root_path: portable(root), all_draft_store: [], draft_ids: 0};
      if (!Array.isArray(index.all_draft_store)) throw new Error("Danh sách dự án CapCut không hợp lệ.");
      index.all_draft_store.unshift({...meta, draft_json_file: portable(path.join(target, "draft_content.json")),
        draft_is_invisible: false, cloud_draft_sync: false, streaming_edit_draft_ready: true, tm_draft_removed: 0});
      index.draft_ids = index.all_draft_store.length;
      await write(indexTemp, index);
      if (await readIndex() !== before) throw new Error("Danh sách dự án CapCut vừa thay đổi. Vui lòng xuất lại.");
      await fs.rename(indexTemp, indexPath);
    } finally {
      await lock.close().catch(() => {});
      await fs.unlink(lockPath).catch(() => {});
    }
    return target;
  } catch (error) {
    await fs.rm(target, {recursive: true, force: true});
    throw error;
  } finally {
    await fs.rm(indexTemp, {force: true}).catch(() => {});
  }
}
