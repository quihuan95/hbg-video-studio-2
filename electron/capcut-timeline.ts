import {narrationCues} from "../shared/narration";
import {sceneEntrance,visualBridges,visualProject,sizedTextCues} from "../shared/scene-review";
import { onScreenCues } from "../shared/sections";
import { randomUUID as id } from "node:crypto";
import { timeline, type Project } from "../shared/types";
import { validateTimeline } from "../shared/video";
import { foregroundScale, textSafeZone } from "../shared/framing";

export function capcutTimeline(template: any, p: Project, paths: Map<string,string>,sounds:import("../shared/soundtrack").SoundClip[]=[]) {
  validateTimeline(p, !!p.voicePath);
  const visual=visualProject(p);
  if(p.beats.some(beat=>beat.review?.angles))validateTimeline(visual);
  const draft = structuredClone(template);
  const [width,height] = p.ratio === "9:16" ? [1080,1920] : p.ratio === "1:1" ? [1080,1080] : [1920,1080];
  draft.materials ||= {};
  for(const key of Object.keys(draft.materials)) draft.materials[key]=[];
  for(const key of ["videos","audios","texts","canvases"]) draft.materials[key]=[];
  draft.tracks=[]; draft.duration=Math.round(p.duration*1e6); draft.fps=30;
  draft.canvas_config={ratio:p.ratio,width,height,background:null};
  draft.keyframes={videos:[],audios:[],texts:[],stickers:[],filters:[],adjusts:[],handwrites:[],effects:[]};
  draft.keyframe_graph_list=[];
  const track=(type:string,name:string)=>{const t={id:id(),type,name,attribute:0,flag:0,segments:[] as any[]};draft.tracks.push(t);return t;};
  const segment=(material:string,start:number,duration:number,source:number,type:string,volume=1,y=0)=>({id:id(),material_id:material,target_timerange:{start:Math.round(start*1000),duration:Math.round(duration*1000)},source_timerange:type==="text"?null:{start:Math.round(source*1000),duration:Math.round(duration*1000)},speed:1,volume,visible:true,reverse:false,render_index:draft.tracks.length,extra_material_refs:[] as string[],common_keyframes:[],keyframe_refs:[],clip:type==="audio"?null:{alpha:1,rotation:0,scale:{x:1,y:1},transform:{x:0,y},flip:{horizontal:false,vertical:false}}});
  const material=(file:string,type:string,duration:number,w=0,h=0)=>{
    const mapped=paths.get(file);if(!mapped)throw new Error(`Thiếu media: ${file}`);
    const mid=id(); const m:any={id:mid,type,path:mapped.replace(/\\/g,"/"),name:file.split(/[\\/]/).pop(),material_name:file.split(/[\\/]/).pop(),duration:Math.round(duration*1000)};
    if(type==="audio"){m.type="extract_music";m.local_material_id=mid;draft.materials.audios.push(m);}
    else {Object.assign(m,{width:w,height:h,has_audio:type==="video",crop_ratio:"free",crop_scale:1,crop:{upper_left_x:0,upper_left_y:0,upper_right_x:1,upper_right_y:0,lower_left_x:0,lower_left_y:1,lower_right_x:1,lower_right_y:1}});draft.materials.videos.push(m);}
    return mid;
  };
  const visuals = track("video","Footage");
  for(const b of timeline(visual)) {
    const a=p.assets.find(a=>a.id===b.assetId)!;
    const mid=material(a.path,a.kind==="image"?"photo":"video",Math.max(a.durationMs,b.durationMs),a.width,a.height);
    const clip=segment(mid,b.timelineInMs,b.durationMs,a.kind==="image"?0:b.sourceInMs,"video",0);
    if(p.backgroundFill === "blur" && !a.placeholder) {
      if (a.kind === "video" && clip.clip) {
        clip.clip.scale = {x: foregroundScale, y: foregroundScale};
      }
      const canvasId=id();
      draft.materials.canvases.push({id:canvasId,type:"canvas_blur",blur:0.5,color:"#00000000",source_platform:0});
      clip.extra_material_refs.push(canvasId);
    } else if(a.width > 0 && a.height > 0 && !a.placeholder) {
      const fit=Math.min(width/a.width,height/a.height);
      const fill=Math.max(width/a.width,height/a.height);
      clip.clip!.scale={x:fill/fit,y:fill/fit};
    }
    visuals.segments.push(clip);
  }
  // Bind effects to the editable source clips. Never bake placeholder pixels
  // into a second video layer that would survive a Replace in CapCut.
  draft.materials.transitions=[];
  const key=(seg:any,property_type:string,time_offset:number,value:number)=>{
    let group=seg.common_keyframes.find((k:any)=>k.property_type===property_type);
    if(!group){
      group={id:id(),material_id:"",property_type,keyframe_list:[]};
      seg.common_keyframes.push(group);
    }
    group.keyframe_list.push({id:id(),curveType:"Line",time_offset,values:[value],
      left_control:{x:0,y:0},right_control:{x:0,y:0},graphID:"",string_value:""});
  };
  for(const [index,beat] of visual.beats.entries()){
    const mode=sceneEntrance(beat);
    if(!mode)continue;
    const clip=visuals.segments[index];
    const duration=Math.min(300000,clip.target_timerange.duration);
    if(mode==="fade"){
      key(clip,"KFTypeAlpha",0,0);
      key(clip,"KFTypeAlpha",duration,1);
    }else for(const axis of ["X","Y"]){
      const scale=clip.clip.scale[axis.toLowerCase()];
      key(clip,"KFTypeScale"+axis,0,scale*1.08);
      key(clip,"KFTypeScale"+axis,duration,scale);
    }
  }
  for(const cut of visualBridges(p)){
    const a=visuals.segments[cut.index-1],b=visuals.segments[cut.index];
    const before=p.assets.find(x=>x.id===visual.beats[cut.index-1].assetId)!;
    const after=p.assets.find(x=>x.id===visual.beats[cut.index].assetId)!;
    const shift=cut.center*1000-b.target_timerange.start;
    // Stills have unlimited handles. Do not pull in unapproved footage.
    if(shift && before.kind==="image" && after.kind==="image"){
      a.target_timerange.duration+=shift;
      b.target_timerange.start+=shift;
      b.target_timerange.duration-=shift;
      for(const clip of [a,b]){
        clip.source_timerange.duration=clip.target_timerange.duration;
        const m=draft.materials.videos.find((v:any)=>v.id===clip.material_id);
        m.duration=Math.max(m.duration,clip.target_timerange.duration);
      }
    }
    const end=a.target_timerange.duration;
    const half=Math.min(300000,Math.floor(Math.min(end,b.target_timerange.duration)/2));
    if(cut.mode==="fade"){
      key(a,"KFTypeAlpha",end-half,1);
      key(a,"KFTypeAlpha",end,0);
      if(sceneEntrance(visual.beats[cut.index])!=="fade"){
        key(b,"KFTypeAlpha",0,0);
        key(b,"KFTypeAlpha",half,1);
      }
      continue;
    }
    const transition=id();
    draft.materials.transitions.push({id:transition,type:"transition",name:"Cross Dissolve",
      effect_id:"6724845717472416269",resource_id:"6724845717472416269",platform:"all",
      duration:half*2,is_overlap:true,category_id:"",category_name:""});
    a.extra_material_refs.push(transition);
    if(cut.mode==="zoom"){
      for(const axis of ["X","Y"]){
        const left=a.clip.scale[axis.toLowerCase()],right=b.clip.scale[axis.toLowerCase()];
        key(a,"KFTypeScale"+axis,end-half,left);
        key(a,"KFTypeScale"+axis,end,left*1.08);
        if(sceneEntrance(visual.beats[cut.index])!=="zoom"){
          key(b,"KFTypeScale"+axis,0,right*1.08);
          key(b,"KFTypeScale"+axis,half,right);
        }
      }
    }
  }
  const body=p.beats.reduce((sum,b)=>sum+b.durationMs,0);

  if(p.voicePath){const voice=track("audio","ElevenLabs voice");voice.segments.push(segment(material(p.voicePath,"audio",p.voiceDurationMs!),0,p.voiceDurationMs!,0,"audio"));}
  for(const name of new Set(sounds.map(c=>c.track))){
    const layer=track("audio",name);
    for(const c of sounds.filter(c=>c.track===name))
      layer.segments.push(segment(material(c.file,"audio",c.duration),c.start,c.duration,0,"audio",c.gain));
  }
  const addTexts = (name: "Subtitles" | "Text on-screen", cues: {text:string;startMs:number;endMs:number}[]) => {
    const title = name === "Text on-screen";
    const scale = title ? 0.43 : 1;
    // CapCut wraps text before applying the clip scale.
    const lineWidth = textSafeZone(width).ratio / scale;
    const fontPath = "C:/Windows/Fonts/Montserrat-Regular.ttf";
    const t = track("text", name);
    for (const c of sizedTextCues(p,cues,title?"titleSize":"subtitleSize")) {
      if (!c.text.trim()) continue;
      const size=(title?20:8)*c.scale;
      const mid = id();
      const style = {
        range: [0, c.text.length], size, bold: !title,
        fill: {content: {solid: {color: [1,1,1]}}},
        ...(title ? {font: {path: fontPath, id: ""}} : {}),
      };
      draft.materials.texts.push({
        id: mid, type: title ? "text" : "subtitle", alignment: 1, typesetting: 0, line_feed: 1,
        line_max_width: lineWidth, force_apply_line_max_width: true,
        fixed_width: -1, fixed_height: -1, oneline_cutoff: false, font_size: size, text_color: "#FFFFFF",
        ...(title ? {font_name: "Montserrat", font_path: fontPath} : {}),
        content: JSON.stringify({text:c.text, styles:[style], layer_weight:1}),
        global_alpha: 1, background_alpha: title ? 1 : 0, background_color: title ? "#023586" : "",
        background_style: title ? 1 : 0, background_round_radius: title ? 0 : 0.12,
        background_height: 0.14, background_width: 0.14,
        // CapCut stores the centered slider position (50%) as zero displacement.
        background_horizontal_offset: 0, background_vertical_offset: 0, check_flag: 7,
      });
      const item = segment(mid, c.startMs, c.endMs-c.startMs, 0, "text", 1, title ? 0.55 : -0.56);
      if (title && item.clip) {
        item.clip.scale = {x:scale, y:scale};
        item.clip.alpha = 0.5;
      }
      t.segments.push(item);
    }
  };
  addTexts("Subtitles",narrationCues(p));
  const titles = onScreenCues(p);
  if (titles.length) addTexts("Text on-screen",titles);
  if (p.logo) {
    const fullFrame = p.logo.endsWith("Logo only - 9x16.png");
    const total = fullFrame ? body : Math.round(p.duration*1000);
    const logo = track("video","Logo");
    const mid = material(p.logo,"photo",total,fullFrame ? 3000 : 0,fullFrame ? 5333 : 0);
    const seg = segment(mid,0,total,0,"video",0);
    if (!fullFrame && seg.clip) {
      seg.clip.scale = {x:0.25,y:0.25};
      seg.clip.transform = {x:-0.6,y:0.76};
    }
    logo.segments.push(seg);
  }
  for (const [i, layer] of draft.tracks.entries()) {
    for (const item of layer.segments) {
      item.render_index = layer.type === "text" ? 14000 + i : i;
      item.track_render_index = i;
    }
  }
  if (p.outro && p.outroDurationMs) {
    const standard = p.outro.endsWith("OUTRO 9x16 3s.mp4");
    const mid = material(p.outro,"video",p.outroDurationMs,standard ? 1080 : width,standard ? 1920 : height);
    const clip = segment(mid,body,p.outroDurationMs,0,"video");
    clip.render_index = 0;
    visuals.segments.push(clip);
  }
  return draft;
}
