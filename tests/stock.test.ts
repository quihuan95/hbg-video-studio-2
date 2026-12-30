import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {FootageStock} from "../electron/footage-stock";
import {defaultReuse,createProject,type Project} from "../shared/types";
import {stockChoices,stockRequest,stockSearch} from "../shared/stock-chat";

test("chat distinguishes a unique video code from a scene shared by several clips",()=>{
  const rows=["Gala.mp4","Hội nghị.mp4"].map((file,i)=>({
    code:i?"V-12345678":"V-AABBCCDD",asset:video(file).assets[0],tags:["SC05"],labels:[],uses:[],analyzed:1
  }));
  assert.equal(stockRequest("Dùng video trong kho đi"),"select");
  const scene=stockChoices("Dùng video chứa footage SC05",rows);
  assert.equal(scene.items.length,2);
  assert.equal(scene.direct,false);
  assert.equal(stockRequest("Có","Dùng video trong kho"),"confirm");
  assert.equal(stockRequest("Không","Dùng video trong kho"),"cancel");
  const code=rows[0].code;
  assert.equal(stockChoices("Dùng video "+code.toLowerCase(),rows).items[0].asset.path,rows[0].asset.path);
  assert.equal(stockChoices("Dùng video "+code+" và V-FFFFFFFF",rows).missing,"V-FFFFFFFF");
  assert.equal(stockSearch(rows,"hoi nghi").length,1);
  assert.equal(stockRequest("Không dùng video "+code),undefined);
  assert.equal(stockChoices("Dùng video trong kho, giữ nguyên tất cả lời đọc",rows).direct,false);
});

function video(file="source.mp4"):Project{
  return {...createProject(),genre:"Gala",assets:[{id:"a",kind:"video",name:file,path:file,width:1024,height:720,durationMs:60000,thumbnail:"a".repeat(64)+".jpg"}],
    beats:[{id:"b",voice:"",overlay:"",caption:"",assetId:"a",sourceInMs:2000,durationMs:3000}]};
}
function temp(t:import("node:test").TestContext,rules={...defaultReuse}){
  const dir=mkdtempSync(path.join(os.tmpdir(),"hbg-stock-"));
  const db=new FootageStock(dir,()=>rules);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  return db;
}
test("content aliases, boundaries and time release",t=>{
  const rules={...defaultReuse},db=temp(t,rules),p=video(),next=video("copy.mp4");
  db.remember(p.assets[0]);db.remember(next.assets[0]);
  db.record(p,"CapCut","draft",0);
  const blocked=db.checker(next,1);
  assert.ok(blocked("copy.mp4",4999,100));
  assert.ok(!blocked("copy.mp4",5000,100));
  assert.ok(!blocked("copy.mp4",0,2000));
  rules.reuseWholeFile=true;
  assert.ok(db.checker(next,1)("copy.mp4",5000,100));
  assert.ok(!db.checker(p,1)("source.mp4",2000,100));
  assert.ok(!db.checker(next,30*86400000)("copy.mp4",2000,100));
  rules.reuseDays=0;
  assert.ok(db.checker(next,31*86400000)("copy.mp4",2000,100));
});
test("count distinct other projects, ignore other genres and repeat exports",t=>{
  const rules={...defaultReuse},db=temp(t,rules),p=video(),next=video(),one=video(),two=video();
  rules.reuseVideos=2;
  one.beats=[];two.beats=[];
  db.record(p,"MP4","old",1);
  db.record(one,"MP4","a",2);
  db.record(one,"CapCut","a2",3);
  db.record({...two,genre:"Tour"},"MP4","b",4);
  assert.ok(db.checker(next,5)("source.mp4",2000,100));
  db.record(two,"MP4","b2",6);
  assert.ok(!db.checker(next,7)("source.mp4",2000,100));
  rules.reuseVideos=0;
  assert.ok(db.checker(next,7)("source.mp4",2000,100));
  rules.reuseDays=0;
  assert.ok(!db.checker(next,7)("source.mp4",2000,100));
});

test("empty project uses stock, skips unavailable aliases and selects only the required source",async t=>{
  const db=temp(t);
  const dir=mkdtempSync(path.join(os.tmpdir(),"hbg-picker-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const a=video(path.join(dir,"stock.mp4")).assets[0];
  const copy={...a,path:path.join(dir,"copy.mp4")};
  writeFileSync(a.path,"test");
  db.remember(a);
  db.remember(copy);
  const shot={id:"s",hash:"a".repeat(64),startMs:0,endMs:6000,status:"complete",verified:true,
    semantic:{description:"setup",actions:[],subjects:[],tags:["SC01"]}} as unknown as import("../shared/analyzer").Shot;
  const p=video();
  p.assets=[];p.beats[0].assetId="";p.beats[0].sceneCodes=["SC01"];
  const result=await db.fill(p,[shot]);
  assert.equal(result.filled,1);
  assert.equal(result.project.assets.length,1);
  assert.equal(result.project.assets[0].path,a.path);
  assert.equal(result.project.beats[0].assetId,result.project.assets[0].id);
  assert.equal(p.assets.length,0);
  const privateAsset={...a,id:"private",path:path.join(dir,"private.mp4"),thumbnail:"b".repeat(64)+".jpg"};
  writeFileSync(privateAsset.path,"test");
  const own=await db.fill({...p,assets:[privateAsset]},[shot,{...shot,hash:"b".repeat(64)}]);
  assert.equal(own.project.beats[0].assetId,"private");
  assert.equal(own.added,0);
  assert.equal((await db.fill({...p,projectSourcesOnly:false,assets:[privateAsset]},[shot])).added,0);
  const fallback=await db.fill({...p,allowStockFallback:true,assets:[{...privateAsset,path:path.join(dir,"missing.mp4")}]},[shot,{...shot,hash:"b".repeat(64)}]);
  assert.equal(fallback.added,1);
  assert.ok(fallback.unavailable>=1);
  assert.equal((await db.fill({...p,projectSourcesOnly:true},[shot])).filled,0);
  assert.equal((await db.fill({...p,inactiveAssets:[copy]},[shot])).filled,0);
  assert.equal((await db.fill({...p,projectSourcesOnly:true,assets:[a]},[shot])).filled,1);
  db.setRemoved([a.path],true);
  assert.equal((await db.fill(p,[shot])).filled,0);
  assert.equal((await db.fill({...p,assets:[a]},[shot])).filled,1);
  db.setRemoved([a.path],false);
  assert.equal((await db.fill(p,[shot])).filled,1);
});

test("removal survives bootstrap and reimport restores usage history",async t=>{
  const {DatabaseSync}=await import("node:sqlite");
  const root=mkdtempSync(path.join(os.tmpdir(),"hbg-stock-removed-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const schema=new DatabaseSync(path.join(root,"shots.sqlite"));
  schema.exec("CREATE TABLE files(hash TEXT,file TEXT,metadata TEXT); CREATE TABLE shots(hash TEXT,data TEXT);");
  schema.close();
  const p=video(),a=p.assets[0];
  const stock=new FootageStock(root);
  try {
    stock.remember(a);
    stock.editLabels([a.path],[{kind:"Hội nghị / Sự kiện",value:"Hội nghị Xuân"}],[]);
    stock.record(p,"MP4","export",1);
    stock.setRemoved([a.path],true);
  } finally {stock.close();}
  const reopened=new FootageStock(root);
  try {
    reopened.bootstrap([p],[]);
    assert.equal(reopened.list().length,0);
    reopened.remember(a);
    assert.equal(reopened.list()[0].uses[0].projectId,p.id);
    const copy={...a,path:"copy.mp4"};
    reopened.remember(copy);
    assert.ok(reopened.list().every(r=>r.labels.some(l=>l.value==="Hội nghị Xuân"&&!l.auto)));
    reopened.editLabels([copy.path],[],[{kind:"Hội nghị / Sự kiện",value:"Hội nghị Xuân"}]);
    assert.ok(reopened.list().every(r=>!r.labels.some(l=>l.value==="Hội nghị Xuân")));
  } finally {reopened.close();}
});

test("Folder hints and existing scene codes generate searchable, removable labels",async()=>{
  const {fileLabels,searchKey}=await import("../shared/stock-labels");
  const a=video("02_su_kien_hoi_nghi/0001.mp4").assets[0];
  const groups=new Map([["SC01","Setup"]]);
  const labels=fileLabels(a,["SC01"],groups,[]);
  assert.ok(labels.some(l=>searchKey(l.value)==="hoi nghi"));
  assert.ok(labels.some(l=>l.value==="Setup"));
  assert.ok(!labels.some(l=>l.kind==="Hội nghị / Sự kiện"));
  const hidden=fileLabels(a,[],groups,[{label:{kind:"Thể loại",value:"Hội nghị"},hidden:true}]);
  assert.ok(!hidden.some(l=>l.value==="Hội nghị"));
});

test("Event labels rank compatible footage and cannot override scene codes",async t=>{
  const db=temp(t);
  const dir=mkdtempSync(path.join(os.tmpdir(),"hbg-rank-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const a=video(path.join(dir,"a.mp4")).assets[0];
  const b={...a,id:"b",path:path.join(dir,"b.mp4"),thumbnail:"b".repeat(64)+".jpg"};
  for(const source of [a,b]){writeFileSync(source.path,"test");db.remember(source);}
  db.editLabels([b.path],[{kind:"Hội nghị / Sự kiện",value:"Hội nghị Xuân"}],[]);
  const p=video();p.assets=[];p.title="Hoi nghi Xuan";p.beats[0].assetId="";p.beats[0].sceneCodes=["SC01"];
  const shots=["a","b"].map(id=>({id,hash:id.repeat(64),startMs:0,endMs:6000,status:"complete",verified:true,
    semantic:{description:"setup",tags:["SC01"],actions:[],subjects:[]}} as unknown as import("../shared/analyzer").Shot));
  assert.equal((await db.fill(p,shots)).project.assets[0].path,b.path);
  shots[1].semantic!.tags=["SC02"];
  assert.equal((await db.fill(p,shots)).project.assets[0].path,a.path);
});

test("Project source selection preserves speech and unaffected scenes and drops disabled references",async()=>{
  const {selectSources,addSources}=await import("../shared/project-sources");
  const p=video();
  const b={...p.assets[0],id:"b",path:"b.mp4"};
  p.assets.push(b);
  p.beats[0].voice="lời đọc";
  p.beats[0].caption="caption";
  p.beats.push({...p.beats[0],id:"other",assetId:"b"});
  p.planChat={turns:[],proposal:{duration:6,ratio:"9:16",rows:[{name:"A",voice:"test",seconds:6,visuals:"test",codes:"SC01"}],picks:[{assetId:"a",shotId:"a1",startMs:0}]}};
  const next=selectSources(p,new Set(["b"]),true);
  assert.equal(next.assets.length,1);
  assert.equal(next.inactiveAssets?.[0].id,"a");
  assert.equal(next.beats[0].assetId,"");
  assert.ok(next.beats[0].missingFootage);
  assert.equal(next.beats[0].voice,"lời đọc");
  assert.equal(next.beats[0].caption,"caption");
  assert.deepEqual(next.beats[1],p.beats[1]);
  assert.equal(next.planChat?.proposal?.picks?.[0],null);
  assert.equal(p.beats[0].assetId,"a");
  assert.equal(addSources(next,[p.assets[0]]).inactiveAssets?.length,0);
});

test("montage uses saved descriptions across catalogs and only splits the requested beat when fully covered",async t=>{
  const db=temp(t),p=video(__filename);
  const first={...p.beats[0],assetId:"",sceneCodes:["TR09"],sceneDescription:"Montage đoàn khách tham quan",durationMs:6000,
    voice:"Một hai ba bốn năm sáu bảy tám",caption:"One two three four five six seven eight"};
  p.beats=[first,{...first,id:"other"}];
  const shots=Array.from({length:4},(_,i)=>({id:String(i),sceneId:String(i),hash:"a".repeat(64),
    startMs:i*2000,endMs:i*2000+1500,status:"complete",
    semantic:{description:"Nhóm người tham quan",quality:"good",subjects:[],actions:[],tags:["SC11"]}} as unknown as import("../shared/analyzer").Shot));
  const partial=await db.fill(p,shots.slice(1),undefined,first.id);
  assert.equal(partial.filled,0);
  assert.deepEqual(partial.project.beats,p.beats);
  const result=await db.fill(p,shots,undefined,first.id);
  const cuts=result.project.beats.slice(0,-1);
  assert.equal(result.filled,1);
  assert.deepEqual(result.missing,[5]);
  assert.equal(new Set(cuts.map(c=>c.sourceInMs)).size,4);
  assert.equal(cuts.reduce((n,c)=>n+c.durationMs,0),6000);
  assert.deepEqual(cuts.map(c=>c.voice),[first.voice,"","",""]);
  assert.deepEqual(cuts.map(c=>c.caption),[first.caption,"","",""]);
  assert.deepEqual(result.project.beats.at(-1),p.beats[1]);
});
