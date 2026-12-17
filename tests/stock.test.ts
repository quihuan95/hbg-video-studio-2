import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {FootageStock} from "../electron/footage-stock";
import {defaultReuse,createProject,type Project} from "../shared/types";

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
  const fallback=await db.fill({...p,assets:[{...privateAsset,path:path.join(dir,"missing.mp4")}]},[shot,{...shot,hash:"b".repeat(64)}]);
  assert.equal(fallback.added,1);
  assert.ok(fallback.unavailable>=1);
});
