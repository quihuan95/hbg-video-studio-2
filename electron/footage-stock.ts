import {defaultReuse,type ReusePolicy} from "../shared/types";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Asset, Project, StockItem, FootageUse } from "../shared/types";
import {usableForScript,type Shot} from "../shared/analyzer";
import {stat} from "node:fs/promises";
import {fillMissingScenes} from "./fill-scenes";
import type { SceneDefinition } from "../shared/scene-library";


const genreOf=(p:Project,rules:ReusePolicy)=>p.genre?.trim() || (p.category==="tour"?"Du lịch":p.category==="event"?"Sự kiện":rules.genre.trim()||"Chung");
const key=(file:string)=>path.resolve(file).toLowerCase();
const digest=(a:Asset)=>a.thumbnail && path.basename(a.thumbnail).match(/^([a-f0-9]{64})\.jpg$/i)?.[1];
type Source={file:string; hash:string; data:string};

export class FootageStock {
  private db:DatabaseSync;
  constructor(root:string, private readonly getRules:()=>ReusePolicy|undefined=()=>defaultReuse) {
    this.db=new DatabaseSync(path.join(root,"shots.sqlite"));
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS stock_sources (
        file TEXT PRIMARY KEY, hash TEXT NOT NULL, data TEXT NOT NULL, imported INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS stock_exports (
        id INTEGER PRIMARY KEY, projectId TEXT NOT NULL, title TEXT NOT NULL, genre TEXT NOT NULL,
        at INTEGER NOT NULL, format TEXT NOT NULL, output TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS stock_cuts (
        exportId INTEGER NOT NULL REFERENCES stock_exports(id), hash TEXT NOT NULL, file TEXT NOT NULL,
        startMs INTEGER NOT NULL, endMs INTEGER NOT NULL, codes TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS stock_cut_hash ON stock_cuts(hash);
      CREATE INDEX IF NOT EXISTS stock_export_project ON stock_exports(projectId);`);
  }
  close(){this.db.close();}
  private transaction(fn:()=>void) {
    this.db.exec("BEGIN IMMEDIATE");
    try {fn();this.db.exec("COMMIT");}
    catch(e){this.db.exec("ROLLBACK");throw e;}
  }
  private put(a:Asset,hash?:string,initial=false){
    if(a.placeholder) return;
    const {description,...data}=a;
    this.db.prepare(`INSERT INTO stock_sources VALUES(?,?,?,?)
      ON CONFLICT(file) DO `+(initial?"NOTHING":"UPDATE SET data=excluded.data,hash=excluded.hash"))
      .run(key(a.path),hash || digest(a) || key(a.path),JSON.stringify(data),Date.now());
  }
  remember(a:Asset,hash?:string){this.put(a,hash);}
  bootstrap(projects:Project[],library:SceneDefinition[]){
    this.transaction(()=>{
      const known=new Map<string,string>();
      for(const r of this.db.prepare("SELECT hash,file,metadata FROM files").all()){
        const file=String(r.file), hash=String(r.hash);
        const {durationMs,width,height}=JSON.parse(String(r.metadata));
        known.set(key(file),hash);
        this.put({id:randomUUID(),path:file,name:path.basename(file),kind:/\.(jpg|jpeg|png)$/i.test(file)?"image":"video",
          durationMs:durationMs||0,width:width||0,height:height||0},hash,true);
      }
      for(const p of projects) for(const a of p.assets){
        const file=key(a.path);
        this.put(a,digest(a)||known.get(file),true);
        // Restore thumbnails without replacing newer imports with stale project data.
        if(a.thumbnail) this.db.prepare("UPDATE stock_sources SET data=json_set(data,'$.thumbnail',?) WHERE file=? AND hash=? AND json_extract(data,'$.thumbnail') IS NULL")
          .run(a.thumbnail,file,digest(a)||known.get(file)||file);
      }
      for(const row of library) for(const a of row.footage??[])
        this.put({...a,id:randomUUID(),width:0,height:0},known.get(key(a.path)),true);
    });
  }
  private sources(){
    return this.db.prepare("SELECT file,hash,data FROM stock_sources ORDER BY imported DESC").all() as unknown as Source[];
  }
  private history(){
    return this.db.prepare(`SELECT hash,projectId,title,genre,at,format,output,startMs,endMs,codes FROM stock_cuts
      JOIN stock_exports ON stock_exports.id=exportId ORDER BY at DESC,exportId DESC`).all()
      .map(r=>({...r,codes:JSON.parse(String(r.codes))})) as unknown as (FootageUse & {hash:string})[];
  }
  list():StockItem[]{
    const uses=new Map<string,FootageUse[]>();
    for(const u of this.history()){
      if(!uses.has(u.hash))uses.set(u.hash,[]);
      uses.get(u.hash)!.push(u);
    }
    const index=new Map<string,{ranges:Set<string>;tags:Set<string>;thumb?:string}>();
    const completed=this.db.prepare(`SELECT hash,json_extract(data,'$.startMs') startMs,
      json_extract(data,'$.endMs') endMs,json_extract(data,'$.frames[0].path') thumb,
      json_extract(data,'$.semantic.tags') tags FROM shots WHERE json_extract(data,'$.status')='complete'`).all();
    for(const r of completed){
      const hash=String(r.hash);
      if(!index.has(hash))index.set(hash,{ranges:new Set(),tags:new Set()});
      const item=index.get(hash)!;
      item.ranges.add(r.startMs+":"+r.endMs);
      if(r.thumb)item.thumb ||= String(r.thumb);
      for(const tag of JSON.parse(String(r.tags||"[]")))item.tags.add(tag);
    }
    return this.sources().map(r=>{
      const asset:Asset=JSON.parse(r.data),info=index.get(r.hash);
      asset.thumbnail ||= info?.thumb;
      return {asset,uses:uses.get(r.hash)??[],tags:[...(info?.tags??[])],analyzed:info?.ranges.size??0};
    });
  }
  private identities(p:Project){
    const hashes=new Map(this.sources().map(r=>[r.file,r.hash]));
    for(const a of p.assets) if(!a.placeholder && digest(a)) hashes.set(key(a.path),digest(a)!);
    return (file:string)=>hashes.get(key(file))||key(file);
  }
  async fill(p:Project,shots:Shot[],signal?:AbortSignal){
    const identity=this.identities(p);
    const checkUse=this.checker(p);
    const excluded=new Set<string>();
    const preferred=new Set(p.assets.map(a=>key(a.path)));
    const hashes=new Set(shots.filter(usableForScript).map(s=>s.hash));
    const choices=new Map<string,Asset[]>();
    function offer(hash:string,a:Asset){
      if(!hashes.has(hash)||a.error||a.placeholder)return;
      if(!choices.has(hash))choices.set(hash,[]);
      choices.get(hash)!.push(a);
    }
    for(const a of p.assets)offer(identity(a.path),a);
    for(const r of this.sources()){
      if(hashes.has(r.hash) && !preferred.has(r.file))offer(r.hash,{...JSON.parse(r.data),id:randomUUID()});
    }
    // Only probe files selected for actual cuts. If a source is offline, retry with
    // its duplicate or the next matching shot, without touching the original beats.
    const readable=new Set<string>();
    let unavailable=0;
    for(;;){
      signal?.throwIfAborted();
      const candidates=[...choices.values()].flatMap(list=>list.slice(0,1));
      const extra=candidates.filter(a=>!preferred.has(key(a.path)));
      const trial={...p,assets:[...p.assets,...extra],beats:p.beats.map(b=>({...b}))};
      const mapped=shots.flatMap(s=>{
        const asset=choices.get(s.hash)?.[0];
        return asset?[{...s,file:asset.path}]:[];
      });
      const result=fillMissingScenes(trial,mapped,(file,start,duration)=>{
        if(!checkUse(file,start,duration))return false;
        excluded.add(file+"@"+start);
        return true;
      },new Set(p.assets.map(a=>a.id)));
      const chosen=new Set(trial.beats.filter((b,i)=>b.assetId!==p.beats[i].assetId || p.beats[i].missingFootage || p.beats[i].placeholderFor)
        .filter(b=>!b.missingFootage&&!b.placeholderFor).map(b=>b.assetId));
      let retry=false;
      await Promise.all([...choices.values()].map(async list=>{
        const a=list[0];
        if(!a||!chosen.has(a.id)||readable.has(a.path))return;
        const info=await stat(a.path).catch(()=>undefined);
        if(info?.isFile() && info.size>0)readable.add(a.path);
        else {list.shift();unavailable++;retry=true;}
      }));
      signal?.throwIfAborted();
      if(retry)continue;
      const added=extra.filter(a=>chosen.has(a.id));
      if(p.assets.length+added.length>5000)throw new Error("Dự án vượt giới hạn 5.000 file. Hãy bỏ bớt tư liệu chưa dùng.");
      trial.assets=[...p.assets,...added];
      return {...result,excluded:excluded.size,unavailable,added:added.length};
    }
  }
  record(p:Project,format:"MP4"|"CapCut",output:string,at=Date.now()){
    const identity=this.identities(p);
    const assets=new Map(p.assets.map(a=>[a.id,a]));
    this.transaction(()=>{
      const id=this.db.prepare("INSERT INTO stock_exports(projectId,title,genre,at,format,output) VALUES(?,?,?,?,?,?)")
        .run(p.id,p.title||"Video "+p.id.slice(0,8),genreOf(p,this.getRules()??defaultReuse),at,format,output).lastInsertRowid;
      const insert=this.db.prepare("INSERT INTO stock_cuts VALUES(?,?,?,?,?,?)");
      for(const b of p.beats){
        const a=assets.get(b.assetId);
        if(!a || a.placeholder || a.error)continue;
        insert.run(id,identity(a.path),a.path,b.sourceInMs,b.sourceInMs+b.durationMs,JSON.stringify(b.sceneCodes||[]));
      }
    });
  }
  checker(p:Project,now=Date.now()){
    const rules=this.getRules()??defaultReuse;
    const {reuseDays:days,reuseVideos:count}=rules;
    if(!days && !count)return ()=>undefined;
    const identity=this.identities(p);
    const genre=genreOf(p,rules).toLowerCase();
    const later=new Set<string>();
    const blocks=new Map<string,Pick<FootageUse,"title"|"at"|"startMs"|"endMs">[]>();
    const uses=this.db.prepare(`SELECT e.id,e.projectId,e.title,e.genre,e.at,c.hash,c.startMs,c.endMs FROM stock_exports e
      LEFT JOIN stock_cuts c ON c.exportId=e.id WHERE e.projectId<>? ORDER BY e.at DESC,e.id DESC`).all(p.id);
    let previous="";
    for(const r of uses){
      if(String(r.genre).toLowerCase()!==genre)continue;
      const projectId=String(r.projectId);
      if(previous && previous!==projectId)later.add(previous);
      previous=projectId;
      if(days && now-Number(r.at)>=days*86400000)break;
      if(count && later.size-Number(later.has(projectId))>=count)continue;
      if(!r.hash)continue;
      const hash=String(r.hash);
      if(!blocks.has(hash))blocks.set(hash,[]);
      blocks.get(hash)!.push({title:String(r.title),at:Number(r.at),startMs:Number(r.startMs),endMs:Number(r.endMs)});
    }
    return (file:string,start:number,duration:number)=>blocks.get(identity(file))?.find(u=>
      rules.reuseWholeFile || (start<u.endMs && u.startMs<start+duration));
  }
  validate(p:Project){
    const blocked=this.checker(p);
    p.beats.forEach((b,i)=>{
      const a=p.assets.find(a=>a.id===b.assetId);
      if(!a || a.placeholder)return;
      const hit=blocked(a.path,b.sourceInMs,b.durationMs);
      if(hit)throw new Error("Cảnh "+(i+1)+" trùng footage đã dùng trong “"+hit.title+"” ("+new Date(hit.at).toLocaleDateString("vi-VN")+"). Hãy đổi đoạn hoặc kiểm tra quy tắc dùng lại.");
    });
  }
}
