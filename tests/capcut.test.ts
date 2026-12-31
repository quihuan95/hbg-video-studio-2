import {test} from "node:test";
import assert from "node:assert/strict";
import {capcutTimeline} from "../electron/capcut-timeline";
import {createProject,voiceSignature} from "../shared/types";
import {textSafeZone} from "../shared/framing";
import {projectSchema} from "../electron/validation";
test("review changes only the selected scene's editable footage, transition and subtitle sizing",()=>{
  const p=createProject(); p.duration=6;
  p.assets=["a","b","c","d"].map(id=>({id,name:id,path:id+".mp4",kind:"video",durationMs:6000,width:1080,height:1920}));
  p.beats=[{id:"first",assetId:"a",sourceInMs:0,durationMs:3000,voice:"First",caption:"This is a long subtitle that we want to keep at normal size.",overlay:""},
    {id:"second",assetId:"b",sourceInMs:0,durationMs:3000,voice:"Second",caption:"This is a long subtitle that needs a smaller size for the scene.",overlay:""}];
  const paths=new Map(p.assets.map(asset=>[asset.path,asset.path]));
  const before=capcutTimeline({},p,paths);
  p.beats[1].review={angles:[{assetId:"c",sourceInMs:1200,durationMs:1500},{assetId:"d",sourceInMs:800,durationMs:1500}],
    subtitleSize:"auto",transition:"dissolve"};
  const saved=projectSchema.parse(JSON.parse(JSON.stringify(p)));
  const after=capcutTimeline({},saved,paths);
  assert.deepEqual(after.tracks[0].segments.map((s:{target_timerange:unknown})=>s.target_timerange),
    [{start:0,duration:3000000},{start:3000000,duration:1500000},{start:4500000,duration:1500000}]);
  assert.equal(after.materials.videos[0].path,before.materials.videos[0].path);
  assert.deepEqual(after.tracks[0].segments[0].source_timerange,before.tracks[0].segments[0].source_timerange);
  assert.equal(after.materials.texts[0].font_size,before.materials.texts[0].font_size);
  assert.ok(after.materials.texts[1].font_size < before.materials.texts[1].font_size);
  assert.equal(after.materials.transitions.length,before.materials.transitions.length+1);
  assert.equal(saved.beats[1].voice,"Second");
});
test("CapCut makes separate text clips with their own voice timestamps within one scene",()=>{
 const p=createProject();p.duration=5;
 p.assets=[{id:"a",name:"a",path:"a.mp4",kind:"video",durationMs:5000,width:1080,height:1920}];
 p.beats=[{id:"b",assetId:"a",durationMs:5000,sourceInMs:0,voice:"Xin chào. Bắt đầu nhé.",caption:"Hello. Let's start.",overlay:""}];
 p.voicePath="voice.mp3";p.voiceSignature=voiceSignature(p);p.voiceDurationMs=4600;
 p.captionCues=[{startMs:200,endMs:4600,text:p.beats[0].caption}];
 p.englishSubtitles={voicePath:p.voicePath,groups:[{index:0,voice:p.beats[0].voice,cues:[
  {startMs:200,endMs:1200,text:"Hello."},{startMs:1750,endMs:4600,text:"Let's start."}
 ]}]};
 const d=capcutTimeline({},p,new Map([["a.mp4","copied.mp4"],["voice.mp3","copied.mp3"]]));
 const captions=d.tracks.find((track:{name:string})=>track.name==="Subtitles");
 assert.deepEqual(captions.segments.map((segment:{target_timerange:unknown})=>segment.target_timerange),
  [{start:200000,duration:1000000},{start:1750000,duration:2850000}]);
 assert.notEqual(captions.segments[0].material_id,captions.segments[1].material_id);
 // A legacy Sheet project can still contain one long cue for the whole scene.
 p.englishSubtitles.groups[0].cues=p.captionCues;
 const legacy=capcutTimeline({},p,new Map([["a.mp4","copied.mp4"],["voice.mp3","copied.mp3"]]));
 assert.deepEqual(legacy.materials.texts.map((m:{content:string})=>JSON.parse(m.content).text),["Hello.","Let's start."]);
 const clips=legacy.tracks.find((t:{name:string})=>t.name==="Subtitles").segments;
 assert.equal(clips.length,2);
 assert.equal(clips[0].target_timerange.start,200000);
 assert.equal(clips[1].target_timerange.start+clips[1].target_timerange.duration,4600000);
});
test("CapCut exports source cuts and editable Unicode captions without rendered MP4",()=>{
 const p=createProject();p.duration=5;p.musicEnabled=false;
 p.assets=[{id:"a",name:"a",path:"a.mp4",kind:"video",durationMs:10000,width:1920,height:1080}];
 p.beats=[{id:"b",assetId:"a",durationMs:5000,sourceInMs:2000,voice:"Xin chào",caption:"Xin chào Việt Nam",overlay:"HBG"}];
 const template={id:"test",materials:{videos:[],texts:[]}};
 const d=capcutTimeline(template,p,new Map([["a.mp4","copied.mp4"]]));
 assert.equal(d.tracks[0].segments[0].source_timerange.start,2000000);
 assert.equal(d.tracks[0].segments[0].target_timerange.duration,5000000);
 assert.equal(JSON.parse(d.materials.texts[0].content).text,"Xin chào Việt Nam");
 assert.equal(d.tracks[1].segments[0].source_timerange,null);
 assert.equal(template.materials.videos.length,0);
 assert.throws(()=>capcutTimeline(template,p,new Map()));
});

test("CapCut applies the 860px safe text width to every text track",()=>{
 const p=createProject();p.duration=5;p.hotline="0123456789";
 p.assets=[{id:"a",name:"a",path:"a.mp4",kind:"video",durationMs:10000,width:1920,height:1080}];
 p.beats=[{id:"b",assetId:"a",durationMs:5000,sourceInMs:0,voice:"",caption:"Phụ đề rất dài tiếng Việt có dấu và English captions ".repeat(10),overlay:"Thẻ từ khóa dài ".repeat(10)}];
 const d=capcutTimeline({},p,new Map([["a.mp4","copied.mp4"]]));
 assert.deepEqual(textSafeZone(1080),{left:110,right:970,width:860,ratio:860/1080});
 assert.equal(d.materials.texts.length,1);
 assert.ok(!d.tracks.some((t:any)=>t.name==="Hotline"));
 for(const m of d.materials.texts){assert.equal(m.type,"subtitle");assert.equal(m.line_max_width,860/1080);assert.equal(m.force_apply_line_max_width,true);assert.equal(m.oneline_cutoff,false);}
 assert.equal(JSON.parse(d.materials.texts[0].content).text,p.beats[0].caption);
 for(const t of d.tracks.filter((t:any)=>t.type==="text")) for(const s of t.segments){assert.equal(s.clip.transform.x,0);assert.equal(s.clip.scale.x,1);}
});

test("blur fill uses editable source and native blurred canvas without changing source timing",()=>{
 const p=createProject();p.duration=5;p.backgroundFill="blur";
 p.assets=[{id:"a",name:"a",path:"a.mp4",kind:"video",durationMs:10000,width:1920,height:1080}];
 p.beats=[{id:"b",assetId:"a",durationMs:5000,sourceInMs:2000,voice:"",caption:"",overlay:""}];
 const restored=projectSchema.parse(JSON.parse(JSON.stringify(p)));
 const d=capcutTimeline({},restored,new Map([["a.mp4","copied.mp4"]]));
 const s=d.tracks[0].segments[0];
 assert.equal(d.materials.canvases[0].type,"canvas_blur");
 assert.ok(s.extra_material_refs.includes(d.materials.canvases[0].id));
 assert.deepEqual(s.clip.scale,{x:1.37,y:1.37});
 assert.deepEqual(s.clip.transform,{x:0,y:0});
 assert.equal(s.source_timerange.start,2000000);
 assert.equal(s.target_timerange.duration,5000000);
 assert.equal(s.volume,0);
 assert.equal(d.materials.videos[0].path,"copied.mp4");
 p.backgroundFill="crop";
 const cropped=capcutTimeline({},p,new Map([["a.mp4","copied.mp4"]]));
 assert.equal(cropped.materials.canvases.length,0);
 assert.ok(cropped.tracks[0].segments[0].clip.scale.x>1);
});

test("Scene styling and HBG end layers stay separate from subtitles", () => {
  const p = createProject();
  p.duration = 8.033;
  p.logo = "Logo only - 9x16.png";
  p.outro = "OUTRO 9x16 3s.mp4";
  p.outroDurationMs = 3033;
  p.assets = [{id:"a",name:"a",path:"a.mp4",kind:"video",durationMs:5000,width:1080,height:1920}];
  p.scenePlan = [{name:"Hook",visuals:"",codes:"SC05",voice:"",seconds:5,onScreen:"Gala Dinner\nMột đêm Gala trong khán phòng hay ngoài trời lung linh?"}];
  p.beats = [{id:"b",assetId:"a",durationMs:5000,sourceInMs:0,voice:"",caption:"Subtitle",overlay:"",planSegment:"Hook"}];
  const paths = new Map([p.logo,p.outro,"a.mp4"].map(file => [file,file]));
  const d = capcutTimeline({},projectSchema.parse(p),paths);
  const [caption,title] = d.materials.texts;
  assert.equal(caption.font_size,8);
  assert.equal(caption.background_alpha,0);
  assert.equal(title.font_name,"Montserrat");
  assert.equal(title.font_size,20);
  const content = JSON.parse(title.content);
  assert.equal(content.styles[0].font.path,"C:/Windows/Fonts/Montserrat-Regular.ttf");
  assert.equal(content.text,"Gala Dinner\nMột đêm Gala trong khán phòng\nhay ngoài trời lung linh?");
  assert.equal(JSON.parse(caption.content).text,"Subtitle");
  assert.equal(title.background_alpha,1);
  assert.equal(title.background_color,"#023586");
  assert.equal(title.background_round_radius,0);
  assert.deepEqual([title.background_width,title.background_height,title.background_horizontal_offset,title.background_vertical_offset],[0.14,0.14,0,0]);
  const first = (name:string) => d.tracks.find((track:any) => track.name === name).segments[0];
  assert.equal(first("Subtitles").clip.alpha,1);
  assert.equal(first("Text on-screen").clip.alpha,0.5);
  assert.deepEqual(first("Text on-screen").clip.scale,{x:0.43,y:0.43});
  assert.ok(!d.tracks.some((track:any) => track.name === "Ending"));
  assert.equal(first("Logo").target_timerange.duration,5000000);
  assert.equal(d.tracks[0].segments[0].target_timerange.start,0);
  assert.equal(d.tracks[0].segments[1].target_timerange.start,5000000);
  assert.equal(d.tracks[0].segments[1].target_timerange.duration,3033000);
  for (const name of ["Logo","Subtitles","Text on-screen"]) assert.equal(first(name).target_timerange.start,0);
});
import { withBrand } from "../shared/video";

test("Legacy projects keep their cuts, custom logo and explicit removals on re-export", () => {
  const old = createProject();
  old.duration = 50;
  old.logo = "custom.png";
  const defaults = {logo:"logo.png", outro:"out.mp4", outroDurationMs:3033};
  const restored = withBrand(old, defaults);
  assert.equal(restored.duration, 53.033);
  assert.equal(restored.logo, old.logo);

  const saved = projectSchema.parse({...restored, logo:undefined, ending:"Ending.mov", endingDurationMs:4267});
  assert.ok(!("ending" in saved));
  assert.equal(withBrand(saved, defaults).logo, undefined);
  assert.equal(withBrand(saved, defaults, true).duration, 53.033);
});

test("CapCut transitions stay on replaceable placeholders without baked overlays",()=>{
 const p=createProject();
 p.duration=16;
 for(let i=0;i<4;i++){
   const key=String(i);
   p.assets.push({id:key,name:key,path:key,kind:"image",durationMs:0,width:1080,height:1920,placeholder:true});
   p.beats.push({id:key,assetId:key,durationMs:4000,sourceInMs:0,voice:"",caption:"",overlay:"",usePlaceholder:true});
 }
 const d=capcutTimeline({},p,new Map(p.assets.map(a=>[a.path,a.path])));
 const clips=d.tracks[0].segments;
 assert.equal(d.materials.videos.length,4);
 assert.equal(d.materials.transitions.length,2);
 assert.equal(d.materials.transitions[0].duration,600000);
 assert.ok(clips[0].extra_material_refs.includes(d.materials.transitions[0].id));
 assert.equal(clips[1].common_keyframes[0].keyframe_list.at(-1).values[0],1.08);
 assert.equal(clips[3].common_keyframes[0].property_type,"KFTypeAlpha");
 assert.equal(clips[3].common_keyframes[0].keyframe_list[0].values[0],0);
});

test("old plans and raw CapCut exports keep ENG SUB out of scene titles",()=>{
  const p=createProject();
  p.duration=5;
  p.assets=[{id:"a",name:"a",path:"a.mp4",kind:"video",durationMs:5000,width:1080,height:1920}];
  const title="CÂN BẰNG HOẠT ĐỘNG CHUNG VÀ RIÊNG";
  p.scenePlan=[{name:"Tour",visuals:"",codes:"TR09",voice:"",seconds:5,onScreen:title+"\nENG SUB: Alongside group activities,\nthe itinerary should allow time."}];
  p.beats=[{id:"b",assetId:"a",durationMs:5000,sourceInMs:0,voice:"",caption:"Original timed subtitle",overlay:"",planSegment:"Tour"}];
  assert.equal(projectSchema.parse(p).scenePlan?.[0].onScreen,title);
  const draft=capcutTimeline({},p,new Map([["a.mp4","a.mp4"]]));
  const [caption,heading]=draft.materials.texts;
  assert.equal(JSON.parse(heading.content).text.replace(/\n/g," "),title);
  assert.equal(JSON.parse(caption.content).text,"Original timed subtitle");
  for(const [input,expected] of [["English subtitles: A long translation",""],["GALA DINNER\nINDOOR VS OUTDOOR","GALA DINNER\nINDOOR VS OUTDOOR"],["Du lịch | phụ đề tiếng Anh: Travel","Du lịch"]]){
    p.scenePlan[0].onScreen=input;
    assert.equal(projectSchema.parse(p).scenePlan?.[0].onScreen,expected);
  }
});

import {publication} from "../shared/publication";
test("post title and description follow voice and highlights without subtitle labels",()=>{
  const p=createProject();
  p.scenePlan=[{name:"Hook",codes:"TR01",seconds:6,voice:"Company Trip: đi đâu? Tham quan cùng đoàn.",visuals:"",onScreen:"ĐI ĐÂU?\nENG SUB: Where?"}];
  assert.equal(publication(p).title,"Company Trip · ĐI ĐÂU?");
  assert.match(publication(p).description,/Tham quan cùng đoàn/);
  p.postTitle="Tiêu đề riêng";p.postDescription="Lời giới thiệu";
  assert.deepEqual(publication(projectSchema.parse(p)),{title:p.postTitle,description:p.postDescription});
});
