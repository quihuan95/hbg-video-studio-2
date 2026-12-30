import {searchKey} from "./stock-labels";
import type {StockItem} from "./types";

const videoCode=/\bV-[0-9a-f]{8}\b/gi;
const source=/\b(?:video|clip|footage|tu lieu|file) (?:co |san |co san )?(?:trong|tu|o|cua) (?:kho|thu vien)\b|\b(?:video|clip|file) (?:chua|co) (?:footage|canh|doan)\b/;
const action=/\b(?:dung|lay|chon|su dung|them|tan dung|dua vao|tim)\b/;
const all=/\b(?:tat ca|toan bo) (?:cac )?(?:video|clip|footage|tu lieu|file)\b|\b(?:ca kho|dung het|lay het)\b|^(?:tat ca|toan bo)$/;
export function stockRequest(message:string,pending?:string){
  const text=searchKey(message);
  if(pending && /^(?:khong|thoi|huy|bo qua|khong dung|khong can)(?: nhe| di| dau)?$/.test(text))return "cancel";
  if(/\b(?:khong|tranh|bo) (?:dung|lay|chon|su dung)\b/.test(text))return;
  if(message.match(videoCode) || (action.test(text)&&(source.test(text)||/\b(?:video|clip|footage) (?:ma )?(?:sc|tr)\d{2,3}\b/.test(text))))return "select";
  if(pending && /^(?:co|ok|dong y|dung|duoc|yes|dung video nay)(?: nhe| di| luon)?$/.test(text))return "confirm";
  if(pending && (all.test(text)||/^(?:ma |video |clip |file )?[a-z]{2}\d{2,3}$/.test(text)))return "select";
}

export function stockChoices(message:string,rows:StockItem[]){
  const videos=rows.filter(r=>r.asset.kind==="video"&&!r.asset.error&&!r.asset.placeholder);
  const codes=[...new Set((message.match(videoCode)??[]).map(c=>c.toUpperCase()))];
  if(codes.length){
    const selected=codes.map(code=>videos.find(r=>r.code===code));
    if(selected.some(r=>!r))return {items:videos,missing:codes.filter((_,i)=>!selected[i]).join(", ")};
    return {items:selected as StockItem[],direct:true};
  }
  const text=searchKey(message);
  const byName=videos.filter(r=>{
    const name=searchKey(r.asset.name);
    return name && (" "+text+" ").includes(" "+name+" ");
  });
  if(byName.length)return {items:byName,direct:byName.length===1};
  const sceneCodes=text.match(/\b(?:sc|tr)\d{2,3}\b/g);
  const items=sceneCodes? videos.filter(r=>r.tags.some(tag=>sceneCodes.includes(tag.toLowerCase()))):videos;
  return {items,direct:all.test(text)&&items.length>0,missing:items.length?undefined:sceneCodes?.join(", ")};
}

export function stockSearch(items:StockItem[],query:string){
  const term=searchKey(query);
  return items.filter(r=>searchKey([r.code,r.asset.name,...r.tags,...r.labels.map(l=>l.value)].join(" ")).includes(term));
}
