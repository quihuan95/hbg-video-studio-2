import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {detectRoot,validRoot} from "../electron/capcut-root";
import {defaultLibrary,searchScenes,analysisGuide,eventLibrary,libraryGuide,loadCatalog,usesTour,planSlots} from "../shared/scene-library";

test("tour upgrade preserves custom scenes, linked media and the event cache key",()=>{
  const old=eventLibrary.map(r=>({...r,footage:[]}));
  const {rows,groups}=loadCatalog(old);
  assert.equal(rows.length,32);
  assert.deepEqual(rows.slice(0,12),old);
  assert.equal(analysisGuide(rows,false),libraryGuide(old));
  assert.match(analysisGuide(rows,true),/TR20:/);
  const scenePlan=[{codes:"TR01 → TR09 / SC11",name:"",voice:"",visuals:"",seconds:5}];
  assert.ok(usesTour({beats:[],scenePlan}));
  assert.deepEqual(planSlots(scenePlan,rows)[1].codes,["TR09","SC11"]);
  assert.equal(loadCatalog({rows:rows.slice(0,-1),groups,tourVersion:1}).rows.length,31);
});
test("CapCut resolves profile, configured path and remembered root, rejects bad or missing libraries",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hbg-root-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const standard=path.join(dir,"Projects","com.lveditor.draft");
  const custom=path.join(dir,"Kho riêng");
  assert.equal(await detectRoot(dir),undefined);
  fs.mkdirSync(standard,{recursive:true});
  assert.equal(await detectRoot(dir),standard);
  fs.mkdirSync(path.join(dir,"Config"));
  fs.writeFileSync(path.join(dir,"Config","globalSetting"),"[General]\r\ncurrentCustomDraftPath="+custom.replaceAll("\\","\\\\")+"\r\n");
  assert.equal(await detectRoot(dir),undefined);
  assert.equal(await detectRoot(dir,standard),standard);
  fs.mkdirSync(custom);
  const index=path.join(custom,"root_meta_info.json");
  fs.writeFileSync(index,"{}");
  assert.equal(await validRoot(custom),false);
  fs.writeFileSync(index,'{"all_draft_store":[]}');
  assert.equal(await detectRoot(dir,standard),custom);
});

test("scene search handles Vietnamese accents, codes and exclusions",()=>{
  const codes=(text:string)=>searchScenes(defaultLibrary,text).map(i=>defaultLibrary[i].code);
  assert.equal(codes("san bay")[0],"TR04");
  assert.deepEqual(codes(" tr20 "),["TR20"]);
  assert.equal(codes("don tiep").includes("TR06"),true);
  assert.ok(codes("sai quoc gia").includes("TR01"));
  assert.equal(codes("").length,32);
  assert.deepEqual(codes("zzzzzz"),[]);
});
