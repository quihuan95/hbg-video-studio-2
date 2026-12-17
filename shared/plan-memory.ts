import type {Project} from "./types";

const fold=(s:string)=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d").replace(/[^\p{L}\p{N}:]+/gu," ").trim();
const durable=/\b(tu gio|tu nay|sau nay|luon|mac dinh|moi (?:video|du an|clip)|tat ca (?:cac )?(?:video|du an|clip)|toi thich|minh thich|thuong dung|quy tac chung|toan bo video)\b/;
const local=/\b((?:video|clip|du an|gala|su kien|lan|dot|bai) nay|rieng|chi lan|khach hang|lien he|vip|ngan sach|bao gia|dia chi|email|so dien thoai|hop dong|ma so|mat khau|token|api key|khong luu|dung ghi nho)\b/;
const directives=/\b(khong dung|khong lay|khong dua|khong hien|khong quay|khong de|loai tru|bat buoc|phai co|giu nguyen|nhat dinh|chi dung|luu y|ghi nho|hay nho|khong nhac|khong su dung)\b/;
const references=/\b(giong|nhu|theo|tham khao|dua vao|lay mau|ke thua|lay lai|dung lai)\b.{0,48}\b(du an|video|clip|lan truoc|hom truoc|ky truoc|dot truoc|cu)\b|\b(du an|video|clip)\b.{0,35}\b(lan truoc|truoc do|hom truoc|truoc day)\b/;

// Never promote a free-form brief, an attachment, or a client name into global memory.
// Only render known editing preferences, with no copy of surrounding text.
function preferences(s:string){
  const out:string[]=[];
  if(/\b(khong|dung bao gio|tranh|bo)\b/.test(s)){
    if(/\b(khong (?:dung |them |can |su dung )?|bo )cta\b/.test(s))out.push("Không dùng CTA.");
    if(/\bkhong (?:dung |them |can )?loi doc\b/.test(s))out.push("Không dùng lời đọc.");
    return out;
  }
  const ratio=s.match(/\b(9:16|16:9|1:1)\b/)?.[1] ||
    (/\b(?:video|khung|ti le|ty le|clip) doc\b/.test(s)?"9:16":/\b(?:video|khung|clip) ngang\b/.test(s)?"16:9":"");
  if(ratio)out.push("Tỉ lệ mặc định "+ratio+".");
  const tone=s.match(/\b(?:giong|van phong|loi doc|cach viet|loi dan)(?: ke| van| dieu| doc| thu am)? (tu nhien|gan gui|chuyen nghiep|trang trong|tre trung|nang dong|ngan gon|sang trong|am ap|hai huoc|suc tich)\b/);
  const tones:Record<string,string>={"tu nhien":"tự nhiên","gan gui":"gần gũi","chuyen nghiep":"chuyên nghiệp","trang trong":"trang trọng","tre trung":"trẻ trung","nang dong":"năng động","ngan gon":"ngắn gọn","sang trong":"sang trọng","am ap":"ấm áp","hai huoc":"hài hước","suc tich":"súc tích"};
  if(tone)out.push("Giọng kể "+tones[tone[1]]+".");
  const seconds=s.match(/\b(?:video|clip|thoi luong|dai|mac dinh|khoang) (\d{1,3}) ?(?:s|giay)\b/);
  if(seconds && +seconds[1]>=5 && +seconds[1]<=600)out.push("Thời lượng mặc định "+seconds[1]+" giây.");
  const words=s.match(/\b(\d{1,2})(?: den| toi)? (\d{1,2}) (?:chu|tu) (?:tren |moi |mot |1 )*dong\b/);
  if(words)out.push("Chữ trên màn hình "+words[1]+"–"+words[2]+" từ mỗi dòng.");
  if(/\b(?:thuong hieu|ten|viet|dung) (?:la )?the hbg m i c e\b/.test(s))out.push("Viết tên thương hiệu là The HBG M.I.C.E.");
  if(/\bphu de tieng anh\b/.test(s))out.push("Phụ đề tiếng Anh.");
  if(/\b(?:loi doc|voice) tieng viet\b/.test(s))out.push("Lời đọc tiếng Việt.");
  return out;
}

export function classifyNotes(request:string){
  const global=new Set<string>(),project=new Set<string>();
  for(const part of request.split(/[\n;!?]+|\.(?=\s|$)/)){
    const raw=part.trim(),text=fold(raw);
    if(!raw||raw.length>260||/https?:|@|\d{8}/i.test(raw))continue;
    if(/\b(khong luu|dung luu|dung ghi nho|khong ghi nho)\b/.test(text))continue;
    const isDefault=durable.test(fold(raw.replace(/mới/giu,"new")));
    const shared=isDefault&&!local.test(text)?preferences(text):[];
    if(shared.length)shared.forEach(rule=>global.add(rule));
    else if(local.test(text)||directives.test(text)||isDefault)project.add(raw);
  }
  return {global:[...global],project:[...project]};
}

export function addNotes(current:string,add:string[]){
  let lines=current?current.split("\n"):[];
  for(const item of add){
    if(lines.some(l=>fold(l)===fold(item)))continue;
    const key=["Tỉ lệ mặc định ","Giọng kể ","Thời lượng mặc định ","Chữ trên màn hình "].find(k=>item.startsWith(k));
    if(key)lines=lines.filter(l=>!l.startsWith(key));
    lines.push(item);
  }
  return lines.join("\n");
}

export function previousPlans(request:string,currentId:string,projects:Project[]){
  const text=fold(request.replace(/giọng/giu,"voice").replace(/đừng/giu,"khong"));
  if(!references.test(text)||/\bkhong (?:lam |dung |lay )?(?:giong|nhu|theo|tham khao)\b/.test(text))return null;
  const stop=new Set("nhu giong video clip du an cua theo toi lam hay cho tham khao dung lai truoc lan hom qua ky dot cu do nhat nay lay mau cach nhip mot cac va tu tren voi quay moi".split(" "));
  const terms=[...new Set(text.split(" ").filter(w=>w.length>1&&!stop.has(w)))];
  const options=projects.flatMap(p=>{
    if(p.id===currentId)return [];
    const rows=p.planChat?.proposal?.rows || p.scenePlan;
    const segments=rows?.length?rows.map(r=>({seconds:r.seconds,codes:r.codes})):p.beats.map(b=>({seconds:b.durationMs/1000,codes:b.sceneCodes?.join("/")||""}));
    if(!segments.length)return [];
    const title=p.title.trim()||p.planChat?.turns[0]?.request.slice(0,70)||p.assets[0]?.name||"Dự án "+p.id.slice(0,8);
    const index=new Set(fold([title,p.genre,rows?.map(r=>r.name).join(" "),p.beats.map(b=>b.planSegment).join(" ")].join(" ")).split(" "));
    const score=terms.filter(t=>index.has(t)).length;
    const cuts=segments.slice(0,20).map(s=>{
      const codes=s.codes.match(/\b(?:SC|TR)\d{1,4}\b|→|->|\//gi)?.slice(0,9).join("")||"";
      return (codes?codes+" ":"")+(s.seconds?Number(s.seconds.toFixed(2))+"s":"");
    }).filter(Boolean);
    const style="Mẫu dựng tham khảo · "+(p.planChat?.proposal?.ratio||p.ratio)+" · "+segments.length+" phân đoạn"+(cuts.length?" · "+cuts.join(" → "):"")+(segments.length>20?" …":"");
    return [{id:p.id,title,style,score,updatedAt:p.updatedAt}];
  }).sort((a,b)=>b.score-a.score||b.updatedAt.localeCompare(a.updatedAt));
  const match=options[0]?.score>0 && options[0].score!==options[1]?.score ? options[0]:
    (!terms.length && /\b(lan truoc|gan nhat|video truoc|du an truoc)\b/.test(text)?options[0]:undefined);
  return {options,match};
}

export function memoryOnly(request:string){
  if(request.includes("?")||/\b(ban thay|ban nghi|the nao|duoc khong|co nen|the con|hay la|nhi|sao|tu van|goi y|so sanh|nhan xet|y kien)\b/.test(fold(request)))return false;
  const text=fold(request.replace(/dùng/giu,"use"));
  if(/^(?:toi thich|minh thich)\b/.test(text) && !classifyNotes(request).global.length)return false;
  return /^(?:hay ghi nho|hay nho|nho giup|ghi nho|luu y|tu gio|tu nay|mac dinh|toi thich|minh thich)\b/.test(text)
    && !/\b(?:tao|dung video|lam video|sua|doi|rut gon|lap|viet kich ban|phan doan|chia canh|them canh|chinh|dung clip)\b/.test(text)
    && !/[\n;]/.test(request) && !/[.!?]\s+\S/.test(request);
}
