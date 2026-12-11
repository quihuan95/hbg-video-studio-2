import { test } from "node:test";
import assert from "node:assert/strict";
import { createProject } from "../shared/types";
import { sections, keywordCues } from "../shared/sections";
import { capcutTimeline } from "../electron/capcut-timeline";
import { projectSchema } from "../electron/validation";

test("legacy keyword and music settings do not add tracks to new drafts", () => {
  const p=createProject(); p.duration=9; p.outro="outro.mp4"; p.outroDurationMs=1000; p.logo="logo.png";
  p.musicEnabled=true; p.musicPath="old-music.wav"; p.hotline="DO NOT SHOW"; p.keywordOpacity=0.65; p.keywordSoundPath="pop.wav";
  p.assets=[{id:"a",name:"Footage",path:"video.mp4",kind:"video",durationMs:10000,width:1920,height:1080}];
  p.beats=[0,1,2,3].map(i=>({id:String(i),assetId:"a",sourceInMs:i*2000,durationMs:2000,voice:"Lời",caption:"English voice translation",overlay:`Keyword ${i}`,sectionStart:i===0 || i===2}));
  const restored=projectSchema.parse(JSON.parse(JSON.stringify(p)));
  assert.equal(sections(restored).length,2);
  assert.deepEqual(keywordCues(restored),[{text:"Keyword 0",startMs:0,endMs:2500},{text:"Keyword 2",startMs:4000,endMs:6500}]);
  const paths=new Map(["video.mp4","outro.mp4","logo.png","pop.wav"].map(f=>[f,f]));
  const draft=capcutTimeline({},restored,paths);
  assert.ok(!draft.tracks.some((t:any) => ["Từ khóa theo mục", "Âm thanh từ khóa", "Background music"].includes(t.name)));
  assert.equal(draft.materials.texts.length, 4);
  assert.equal(draft.tracks.find((t:any)=>t.name==="Logo").segments[0].target_timerange.duration,9000000);
  assert.ok(!draft.tracks.some((t:any)=>t.name==="Hotline"));
  p.keywordSoundEnabled=false;
  assert.ok(!capcutTimeline({},p,paths).tracks.some((t:any)=>t.name==="Âm thanh từ khóa"));
});

test("short and legacy sections do not repeat keywords for each shot", () => {
 const p=createProject();
 p.beats=[0,1].map(i=>({id:String(i),assetId:"",sourceInMs:0,durationMs:500,voice:"",caption:"",overlay:`Key ${i}`}));
 assert.deepEqual(keywordCues(p),[{text:"Key 0",startMs:0,endMs:1000}]);
 p.beats[0].overlay="";
 assert.deepEqual(keywordCues(p),[]);
});
