import type {Asset,Project} from "./types";
import {sceneDescription} from "./scene-description";

export function addSources(p:Project, added:Asset[]){
  const paths=new Set(p.assets.map(a=>a.path.toLowerCase()));
  const assets=[...p.assets];
  for(const asset of added){
    const path=asset.path.toLowerCase();
    if(!paths.has(path)){
      assets.push(asset);
      paths.add(path);
    }
  }
  return {assets,inactiveAssets:p.inactiveAssets?.filter(a=>!paths.has(a.path.toLowerCase()))};
}

export function selectSources(p:Project, selected:Set<string>,projectSourcesOnly:boolean):Project{
  const files=[...p.assets,...p.inactiveAssets??[]];
  const assets=files.filter(a=>a.placeholder||a.error||selected.has(a.id));
  const inactiveAssets=files.filter(a=>!a.placeholder&&!a.error&&!selected.has(a.id));
  const inactive=new Map(inactiveAssets.map(a=>[a.id,a]));
  const beats=p.beats.map(b=>{
    const asset=inactive.get(b.assetId);
    if(!asset)return b.placeholderSource && inactive.has(b.placeholderSource.assetId)
      ? {...b,placeholderSource:undefined}:b;
    const description=sceneDescription(b,asset);
    return {...b,assetId:"",sourceInMs:0,sceneDescription:description,
      placeholderFor:undefined,placeholderSource:undefined,
      missingFootage:{suggestedFootage:description,reason:"File đã tắt trong dự án.",reanalyzeSuggestion:"Chọn nguồn khác trong Tư liệu riêng."}};
  });
  const planChat=p.planChat && {...p.planChat,memoryKey:undefined};
  const proposal=planChat?.proposal;
  if(planChat && proposal?.picks){
    planChat.proposal={...proposal,picks:proposal.picks.map(pick=>pick && inactive.has(pick.assetId)?null:pick)};
  }
  const changed=p.beats.some(b=>inactive.has(b.assetId));
  return {...p,allowStockFallback:!projectSourcesOnly,projectSourcesOnly,assets,inactiveAssets,beats,planChat,
    ...(changed?{output:undefined,outputNotice:undefined}:{})};
}

export function projectOnly(p:Project){
  return !!p.projectSourcesOnly || (!p.allowStockFallback && (p.assets.some(a=>!a.placeholder) || !!p.inactiveAssets?.length));
}
