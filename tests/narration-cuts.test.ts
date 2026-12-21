import test from "node:test";
import assert from "node:assert/strict";
import {fillMissingScenes} from "../electron/fill-scenes";
import {narrationCues,narrationGroups,recordingText} from "../shared/narration";
import {createProject,voiceSignature,type Project} from "../shared/types";
import type {Shot} from "../shared/analyzer";

function fixture(){
  const descriptions=["Trang trí hoa tươi","Dụng cụ bàn tiệc","Nhân viên phục vụ","Rừng thông"];
  const assets=descriptions.map((name,i)=>({name,id:String(i),path:i+".mp4",durationMs:11000,kind:"video" as const,width:1920,height:1080}));
  const shots=descriptions.map((description,i)=>({file:assets[i].path,hash:String(i),sceneId:String(i),status:"complete",startMs:0,endMs:11000,
    semantic:{description,tags:[],subjects:[],actions:[],quality:"good"}} as unknown as Shot));
  const p:Project={...createProject(),assets,beats:[{id:"scene",assetId:"",sourceInMs:0,durationMs:7200,voice:descriptions.slice(0,3).join(", "),
    caption:"Flowers, tableware and service.",overlay:"Dịch vụ",sceneDescription:"Dịch vụ hội nghị"}]};
  return {p,shots};
}
test("spoken ideas order the pictures even when every shot could fill the whole sentence",()=>{
  const {p,shots}=fixture();
  fillMissingScenes(p,shots.reverse());
  assert.deepEqual(p.beats.map(b=>b.assetId),["0","1","2"]);
  assert.equal(p.beats.reduce((n,b)=>n+b.durationMs,0),7200);
  assert.equal(narrationGroups(p.beats).length,1);
  assert.deepEqual(p.beats.map(b=>b.overlay),["Dịch vụ","",""]);
});
test("picture-only recut preserves recording, subtitles, timing and original anchor",()=>{
  const {p,shots}=fixture();
  p.beats[0].assetId="1";p.beats[0].sourceInMs=400;
  p.voicePath="voice.wav";p.voiceSignature=voiceSignature(p);
  p.captionCues=[{startMs:125,endMs:6900,text:p.beats[0].caption}];
  const text=recordingText(p),cues=narrationCues(p);
  const recut=()=>fillMissingScenes(p,shots,undefined,undefined,undefined,undefined,true);
  assert.equal(recut().filled,1);
  assert.deepEqual(p.beats.map(b=>b.assetId),["0","1","2"]);
  assert.equal(p.beats[1].sourceInMs,400);
  assert.equal(recordingText(p),text);
  assert.equal(p.voiceSignature,voiceSignature(p));
  assert.deepEqual(narrationCues(p),cues);
  assert.equal(recut().filled,0);
});
test("keep one shot if the other ideas are blocked or needed later",()=>{
  const {p,shots}=fixture();
  p.beats.push({...p.beats[0],id:"later",voice:"Nhân viên phục vụ",sceneDescription:"Nhân viên phục vụ"});
  fillMissingScenes(p,shots,file=>file==="1.mp4");
  assert.deepEqual(p.beats.map(b=>b.assetId),["0","2"]);
});
