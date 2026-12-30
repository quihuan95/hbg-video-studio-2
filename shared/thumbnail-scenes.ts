import type {Project} from "./types";
import {projectShots,usableForScript,type Shot} from "./analyzer";
import {searchKey} from "./stock-labels";
import {sceneAngles} from "./scene-review";
import {sceneDescription} from "./scene-description";
import {visualSearch} from "./visual-search";

export function sceneQuery(message:string){
  const text=searchKey(message);
  if(/\b(?:tao|gen|ve|sinh) (?:anh|hinh|nen|minh hoa)|\b(?:giu nguyen nen|khong doi nen|khong chon|dung chon)\b/.test(text))return;
  if(/\bv [a-f0-9]{8}\b/.test(text))return text;
  if(/^(?:sc|tr)\d+$/.test(text))return text;
  const stock=/\b(?:trong|tu|o) (?:kho|thu vien)\b/.test(text);
  const match=text.match(/\b(?:chon|lay|dung|doi|thay|tim|uu tien|su dung|chuyen sang|cho toi|cho minh|cho) (?:giup (?:toi |minh )?)?(?:anh |hinh |nen |khung hinh )?(?:canh|doan|footage|shot)\b(.*)/)
    ??text.match(/^(?:canh|doan|shot)\b(.*)/);
  if(!match){
    const code=text.match(/\b(?:sc|tr)\d+\b/);
    if(code&&/\b(?:chon|lay|tim|dung|doi|thay)\b/.test(text))return code[0];
    return stock?"":undefined;
  }
  return match[1].replace(/^\s*(?:co |cua |ve |quay |hinh )+/,"").replace(/\b(?:lam|cho|vao|de lam|tren) (?:anh bia|thumbnail|thumb|cover)\b.*$/,"")
    .replace(/\b(?:giu|doi|sua) (?:nguyen )?chu\b.*$/,"").replace(/\b(?:di|nhe|nha|voi|ay|do)\s*$/,"").trim();
}

export function thumbnailFrames(p:Project,shots:Shot[]=[]){
  const assets=new Map(p.assets.filter(a=>!a.error&&!a.placeholder).map(a=>[a.id,a]));
  const analyzed=projectShots(p.assets,shots).filter(usableForScript);
  const byFile=new Map<string,Shot[]>();
  for(const shot of analyzed){
    const list=byFile.get(shot.file)??[];
    list.push(shot);
    byFile.set(shot.file,list);
  }
  return p.beats.flatMap((b,i)=>{
    if(!b.review?.angles&&(b.missingFootage||b.placeholderFor))return [];
    const angles=sceneAngles(b);
    return angles.flatMap((angle,j)=>{
      const asset=assets.get(angle.assetId);
      if(!asset)return [];
      const seconds=asset.kind==="image"?0:Math.min(angle.sourceInMs+angle.durationMs*.45,asset.durationMs-1)/1000;
      if(seconds<0)return [];
      const shot=byFile.get(asset.path)?.find(s=>s.startMs<=seconds*1000&&s.endMs>seconds*1000);
      const info=shot?.semantic;
      const detail=info?.description||(!b.sceneDescription&&asset.description?sceneDescription({...b,...angle,voice:""},asset):"");
      const visual=[detail,b.sceneDescription,b.planSegment,...b.sceneCodes??[],b.overlay,b.voice].filter(Boolean).join(" · ").slice(0,300);
      const name="Cảnh "+(i+1)+(angles.length>1?" · Góc "+(j+1):"")+" · "+asset.name;
      return [{scene:i+1,angle:j+1,file:asset.path,seconds,name,visual,shot,
        description:detail||b.sceneDescription||b.planSegment||asset.name,codes:[...info?.tags??[],...b.sceneCodes??[]]}];
    });
  });
}

export type CoverScene=ReturnType<typeof thumbnailFrames>[number];

export function additionalFrames(p:Project,shots:Shot[],cuts:CoverScene[]){
  const used=new Set(cuts.map(f=>f.file));
  const covered=new Set(cuts.map(f=>f.shot?.id));
  const analyzed=projectShots(p.assets,shots).filter(usableForScript);
  const files=new Set(analyzed.map(s=>s.file));
  const result:CoverScene[]=[];
  for(const asset of p.assets){
    if(asset.error||asset.placeholder||used.has(asset.path)||files.has(asset.path))continue;
    if(asset.kind==="video"&&asset.durationMs<=0)continue;
    const seconds=asset.kind==="image"?0:asset.durationMs/2000;
    const description=asset.description&&!/^[\[{]/.test(asset.description.trim())?asset.description:asset.name;
    result.push({scene:0,angle:1,file:asset.path,seconds,name:asset.name,description,visual:description.slice(0,300),shot:undefined,codes:[]});
  }
  for(const shot of analyzed){
    if(covered.has(shot.id))continue;
    const asset=p.assets.find(a=>a.path===shot.file);
    if(!asset||asset.kind!=="video"||shot.startMs>=asset.durationMs)continue;
    const seconds=Math.min((shot.startMs+shot.endMs)/2,asset.durationMs-1)/1000;
    const description=shot.semantic!.description;
    const name=asset.name+" · "+seconds.toFixed(1)+"s";
    result.push({scene:0,angle:1,file:asset.path,seconds,name,description,visual:description.slice(0,300),shot,codes:shot.semantic!.tags});
  }
  return result;
}

export function matchScenes(frames:CoverScene[],query:string){
  const guest=/\b(?:khach(?! san)|dai bieu|nguoi tham du|du khach|khan gia)\b/;
  const guestQuery=guest.test(query);
  const guestCodes=["SC06","SC09","TR06","TR12","TR18"];
  const codes=query.match(/\b(?:sc|tr)\d+\b/g)?.map(code=>code.toUpperCase())??[];
  const terms=query.replace(/\b(?:khach hang|doan khach|khach tham du|du khach|dai bieu|nguoi tham du|khan gia)\b/g,"khach")
    .split(" ").filter(word=>word&&!["khach","nguoi","can","nhom","dang","co","trong","voi","ma","la","cua","doan","toan"].includes(word));
  const search=visualSearch(query,codes);
  return frames.filter(frame=>{
    const tags=frame.codes.map(code=>code.toUpperCase());
    if(codes.length)return tags.some(code=>codes.includes(code));
    const info=frame.shot?.semantic;
    const text=searchKey([frame.description,frame.name,...info?.subjects??[],...info?.actions??[],info?.angle,info?.setting].join(" "));
    if(query.includes("khach san"))return /\bkhach san\b/.test(text);
    if(guestQuery&&!guest.test(text)&&!tags.some(code=>guestCodes.includes(code)))return false;
    if(!terms.length)return guestQuery;
    if(!guestQuery&&frame.shot&&search(frame.shot,true)>0)return true;
    return terms.every(term=>(" "+text+" ").includes(" "+term+" "));
  });
}
