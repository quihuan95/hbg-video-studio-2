import type {Asset} from "./types";

export const labelKinds=["Thể loại","Hội nghị / Sự kiện","Địa điểm","Khách hàng","Chủ đề","Khác"] as const;
export type StockLabel={kind:typeof labelKinds[number];value:string};
export type DisplayLabel=StockLabel & {auto:boolean};
export const labelKey=(l:StockLabel)=>l.kind+"|"+l.value.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
export const searchKey=(s:string)=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d").replace(/[^\p{L}\p{N}]+/gu," ").trim();

const categories:[RegExp,string][]=[
  [/\b(hoi nghi|hoi thao|conference|congress|seminar)\b/,"Hội nghị"],
  [/\b(su kien|event)\b/,"Sự kiện"],
  [/\b(team building|teambuilding)\b/,"Team Building"],
  [/\b(gala|yep|year end party)\b/,"Gala"],
  [/\b(tour|du lich|company trip)\b/,"Du lịch"],
  [/\boutbound\b/,"Tour nước ngoài"],[/\binbound\b/,"Tour inbound"],
  [/\bhau truong\b/,"Hậu trường"],[/\bsan khau\b/,"Sân khấu"]
];

export function fileLabels(asset:Asset,tags:string[],groups:Map<string,string>,saved:{label:StockLabel;hidden:boolean}[]){
  const result=new Map<string,DisplayLabel>();
  const add=(label:StockLabel,auto=true)=>result.set(labelKey(label),{...label,auto});
  const parts=asset.path.split(/[\\/]/).slice(-3);
  const title=searchKey(parts.join(" "));
  for(const [pattern,value] of categories)if(pattern.test(title))add({kind:"Thể loại",value});
  for(const [pattern,value] of [[/\bnhat ban\b/,"Nhật Bản"],[/\bquang ninh\b/,"Quảng Ninh"],[/\bnha trang\b/,"Nha Trang"],[/\bha noi\b/,"Hà Nội"],[/\bda nang\b/,"Đà Nẵng"],[/\bda lat\b/,"Đà Lạt"]] as const)
    if(pattern.test(title))add({kind:"Địa điểm",value});
  const event=parts.slice().reverse().map(x=>x.replace(/\.[a-z0-9]{2,5}$/i,"").replace(/_/g," ").replace(/^(?:SRC\s+)?\d+\s+/i,"").trim())
    .find(x=>!/\b(he thong|can gi|can canh|san khau|toan canh|thiet bi)\b/.test(searchKey(x)) && /\b(hoi nghi|hoi thao|conference|congress|seminar)\b/.test(searchKey(x)) && /\p{L}/u.test(searchKey(x).replace(/\b(hoi nghi|hoi thao|conference|congress|seminar|su kien|event|source|footage|video|clip)\b/g,"")) && x.length<=120);
  if(event)add({kind:"Hội nghị / Sự kiện",value:event});
  for(const tag of tags){
    const value=groups.get(tag.toUpperCase().trim());
    if(value)add({kind:"Chủ đề",value});
  }
  if(!result.size)add({kind:"Khác",value:asset.kind==="image"?"Ảnh":asset.width>asset.height?"Video ngang":asset.width<asset.height?"Video dọc":"Video"});
  for(const {label,hidden} of saved){
    if(hidden)result.delete(labelKey(label));
    else add(label,false);
  }
  return [...result.values()].sort((a,b)=>Number(a.auto)-Number(b.auto));
}
