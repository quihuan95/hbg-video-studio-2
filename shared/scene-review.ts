import {timeline, type Beat, type Cue, type Project} from "./types";
import {bridges, type Bridge} from "./mix";

export type SceneAngle = Pick<Beat,"assetId"|"sourceInMs"|"durationMs">;
export type TextSize = "auto" | "small" | "normal";
export type SceneReview = {
  angles?: SceneAngle[];
  transition?: "cut" | "fade" | "dissolve" | "zoom";
  titleSize?: TextSize;
  subtitleSize?: TextSize;
};
export type ReviewProposal = { id: string; reply: string; review?: SceneReview };

export function sceneAngles(beat:Beat):SceneAngle[] {
  return beat.review?.angles ?? [{assetId:beat.assetId,sourceInMs:beat.sourceInMs,durationMs:beat.durationMs}];
}

export function sceneEntrance(beat:Beat) {
  const mode=beat.review?.transition;
  return sceneAngles(beat).length===1 && (mode==="fade" || mode==="zoom") ? mode : undefined;
}

export function visualProject(p:Project):Project {
  const beats = p.beats.flatMap(beat=>{
    if(!beat.review?.angles)return [beat];
    if(beat.review.angles.reduce((sum,angle)=>sum+angle.durationMs,0)!==beat.durationMs)
      throw new Error("Thời lượng cảnh đã đổi. Hãy nhận xét lại các góc quay của cảnh này.");
    return beat.review.angles.map((angle,index)=>({
      ...beat,...angle,id:index ? `${beat.id}/${index}` : beat.id,
      missingFootage:undefined,placeholderFor:undefined,review:index===0 && beat.review?.angles?.length===1
        ? {transition:sceneEntrance(beat)} : undefined,
    }));
  });
  return {...p,beats};
}

export function visualBridges(p:Project):Bridge[] {
  const original = bridges(p);
  const flat = visualProject(p).beats;
  let offset = 0;
  const result:Bridge[]=[];
  for(const [i,beat] of timeline(p).entries()){
    const previous = original.find(cut=>cut.index===i);
    const angles = sceneAngles(beat);
    if(previous && flat[offset-1]?.durationMs>=800 && angles[0].durationMs>=800)
      result.push({...previous,index:offset});
    let center=beat.timelineInMs;
    for(let j=1;j<angles.length;j++){
      center+=angles[j-1].durationMs;
      const mode=beat.review?.transition;
      if(mode && mode!=="cut" && angles[j-1].durationMs>=800 && angles[j].durationMs>=800)
        result.push({index:offset+j,start:center-300,center,mode});
    }
    offset+=angles.length;
  }
  return result;
}

export function sizedTextCues(p:Project,cues:Cue[],kind:"titleSize"|"subtitleSize") {
  const styled=timeline(p).filter(b=>b.review?.[kind] && b.review[kind]!=="normal");
  return cues.flatMap(cue=>{
    const length=Math.max(...cue.text.split(/\r?\n/).map(line=>[...line].length));
    const threshold=kind==="titleSize"?26:42;
    const ranges=styled.filter(b=>b.timelineInMs<cue.endMs && b.timelineOutMs>cue.startMs);
    const points=[...new Set([cue.startMs,cue.endMs,...ranges.flatMap(b=>[
      Math.max(cue.startMs,b.timelineInMs),Math.min(cue.endMs,b.timelineOutMs)
    ])])].sort((a,b)=>a-b);
    return points.slice(1).map((endMs,i)=>{
      const startMs=points[i];
      const size=ranges.find(b=>b.timelineInMs<=startMs && b.timelineOutMs>=endMs)?.review?.[kind];
      const scale=size==="small"?.8:size==="auto" && length>threshold?Math.max(.65,threshold/length):1;
      return {...cue,startMs,endMs,scale};
    });
  });
}
