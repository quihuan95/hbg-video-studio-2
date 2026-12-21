import {bridges,builtins} from "../shared/mix";
import {detectPulse} from "../electron/audio-library";
import test from "node:test";
import assert from "node:assert/strict";
import { soundPlan } from "../shared/soundtrack";
import { createProject } from "../shared/types";

function demo(){
  return {...createProject(),outro:"OUTRO 9x16 3s.mp4",outroDurationMs:3033,
    beats:[8,10,8,10,9,5].map((s,i)=>({id:String(i),assetId:"",sourceInMs:0,voice:"",overlay:"",caption:"",
      durationMs:s*1000,sceneCodes:["TR01"],planSegment:String(i),sectionStart:true}))};
}
test("Tour soundtrack follows edits, respects custom outro and stays inside the timeline",()=>{
  const p=demo();
  const clips=soundPlan(p);
  assert.equal(clips[0].duration,50000);
  assert.match(clips[0].file,/Da-Lat/);
  assert.ok(clips.some(c=>c.start===7805 && c.file==="01-Air.wav"));
  assert.equal(clips.at(-1)?.start,50000);
  p.beats[0].durationMs=6500;
  assert.equal(soundPlan(p).at(-1)?.start,48500);
  p.outro="custom.mp4";
  assert.ok(soundPlan(p).every(c=>c.start+c.duration<=48500));
});
test("Disabled and legacy sound settings remain silent until enabled",()=>{
  const p=demo();
  assert.deepEqual(soundPlan({...p,soundEnabled:false}),[]);
  assert.deepEqual(soundPlan({...p,soundEnabled:undefined,musicPath:"legacy.wav"}),[]);
  assert.match(soundPlan({...p,beats:p.beats.map(b=>({...b,sceneCodes:["SC07"]}))})[0].file,/Event/);
});

test("Beat sync only moves the transition, within 125ms, and aligns its sound",()=>{
  const p=demo();
  const original=JSON.stringify(p);
  const list=bridges(p);
  assert.equal(list[0].center,8125);
  assert.equal(bridges({...p,beatSync:false})[0].center,8000);
  assert.equal(bridges({...p,transition:"cut"}).length,0);
  assert.equal(bridges({...p,musicChoice:builtins[1]})[0].center,8000);
  assert.ok(soundPlan({...p,sfxChoice:builtins[3]}).some(c=>c.start===8125-140 && c.file===builtins[3].file));
  assert.equal(JSON.stringify(p),original);
});
test("Pulse detection on imported music",()=>{
  const pcm=new Int16Array(960*600);
  for(let i=10;i<600;i+=50)pcm[i*960]=15000;
  assert.deepEqual(detectPulse(pcm),{bpm:120,phase:100});
});

test("Half-volume music and logo and restrained accent levels",()=>{
  const clips=soundPlan(demo());
  assert.equal(clips[0].gain,.5);
  assert.equal(clips.at(-1)?.gain,.24);
  assert.ok(clips.slice(1,-1).every(c=>c.gain<.09));
});
