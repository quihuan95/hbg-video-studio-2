import {parseProjectSources} from "./footage-paths";
import {planRowSchema,planSlots,type SceneDefinition,type PlanRow} from "./scene-library";
import type {Project,PlanChat} from "./types";
import {searchKey} from "./stock-labels";

// Old CSV snapshots stored UTF-8 bytes as individual Latin-1 characters.
export function repairSheetText(text:string) {
  if(!/[ÃÄÂâá][\x80-\xbf]/.test(text)||/[^\x00-\xff]/.test(text))return text;
  try {
    const bytes=Uint8Array.from(text,c=>c.charCodeAt(0));
    return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  } catch {return text;}
}

// sheet_to_csv uses tabs, doubled quotes and quoted multiline cells.
export function table(text:string) {
  const rows:string[][]=[];
  let row:string[]=[],cell="",quoted=false;
  for(let i=0;i<=text.length;i++){
    const c=text[i]??"\n";
    if(quoted){
      if(c!=='"')cell+=c;
      else if(text[i+1]==='"'){cell+='"';i++;}
      else quoted=false;
    }else if(c==='"'&&!cell)quoted=true;
    else if(c==="\t"||c==="\n"){
      row.push(cell.trim());cell="";
      if(c==="\n"){rows.push(row);row=[];}
    }else cell+=c;
  }
  if(quoted)throw new Error("Bảng bị cắt giữa ô. Hãy gắn lại toàn bộ trang tính.");
  return rows;
}

const timeHeader=/^time\s*(?:line|code)\b/i;
const titleField="(?:title|tieu de)";
const descriptionField="(?:des|desc|description|mo ta)";
const header=(field:string)=>new RegExp("^(?:youtube |video |post )?"+field+"(?: (?:video|youtube|dang tai|bai dang))?$");
const titleHeader=header(titleField),descriptionHeader=header(descriptionField);
type PostFields=Pick<Project,"postTitle"|"postDescription">;
function column(text:string,field:string){
  const match=text.match(new RegExp("\\b"+field+" (?:nam |o |la |trong |tu |lay tu |nam o |o trong )?cot ([a-z]{1,3})\\b"));
  if(!match)return;
  return [...match[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-96,0)-1;
}
export function publicationRequest(message:string,previous?:string){
  const text=searchKey(message);
  const title=column(text,titleField),description=column(text,descriptionField);
  const row=text.match(/\b(?:dong|hang|row) (\d+)\b/);
  if(previous&&row&&/^(?:lay |chon )?(?:dong|hang|row) \d+(?: nhe| di)?$/.test(text))return publicationRequest(previous+" "+message);
  const requested=title!==undefined||description!==undefined||
    (/\b(?:lay|dung|gan|dien|cap nhat|su dung)\b/.test(text)&&/\b(?:title|tieu de|des|desc|description|mo ta)\b/.test(text)&&/\b(?:kich ban|bang|file|cot|sheet)\b/.test(text));
  if(!requested)return;
  return {title,description,row:row?Number(row[1]):undefined};
}
export function sheetPublication(text:string,request?:ReturnType<typeof publicationRequest>):{fields:PostFields}|{ambiguous:true}|{invalid:true}|undefined{
  if(!text.includes("\t"))return;
  const rows=table(text);
  const titles=new Set<string>(),descriptions=new Set<string>();
  const headers=rows.map(row=>row.map(searchKey));
  const h=headers.findIndex(row=>row.some(c=>titleHeader.test(c))&&row.some(c=>descriptionHeader.test(c)));
  const title=request?.title??(h<0?-1:headers[h].findIndex(c=>titleHeader.test(c)));
  const description=request?.description??(h<0?-1:headers[h].findIndex(c=>descriptionHeader.test(c)));
  const add=(target:Set<string>,value:string|undefined)=>{if(value?.trim())target.add(value.trim());};
  if(title>=0||description>=0){
    for(const [i,row] of rows.entries()){
      if(request?.row!==undefined&&i+1!==request.row)continue;
      if(i<=h||headers[i].some(c=>c==="thong tin dang tai"))continue;
      if(title>=0&&(h>=0||!titleHeader.test(headers[i][title]||"")))add(titles,row[title]);
      if(description>=0&&(h>=0||!descriptionHeader.test(headers[i][description]||"")))add(descriptions,row[description]);
    }
  }else{
    const start=headers.findIndex(row=>row.includes("thong tin dang tai"));
    if(start<0)return;
    for(const row of rows.slice(start+1)){
      const cells=row.filter(Boolean);
      if(cells.length<2)continue;
      const label=searchKey(cells[0]);
      if(titleHeader.test(label))add(titles,cells[1]);
      if(descriptionHeader.test(label))add(descriptions,cells[1]);
    }
  }
  if(titles.size>1||descriptions.size>1)return {ambiguous:true} as const;
  const fields:PostFields={};
  const postTitle=[...titles][0],postDescription=[...descriptions][0];
  if(postTitle)fields.postTitle=postTitle;
  if(postDescription)fields.postDescription=postDescription;
  if(!postTitle&&!postDescription)return;
  if(postTitle?.includes("\n")||postTitle?.length>160||postDescription?.length>5000)return {invalid:true} as const;
  return {fields};
}
export function sheetPaths(text:string){
  if(!text.includes("\t"))return [];
  const rows=table(text);
  const h=rows.findIndex(r=>r.some(c=>timeHeader.test(c)));
  if(h<0)return [];
  const cols=rows[h].flatMap((c,i)=>/^(source\b|footage\b|đường dẫn\b|nguồn\b|hình ảnh\b)/i.test(c)?[i]:[]);
  const {paths,links}=parseProjectSources(rows.slice(h+1).flatMap(r=>cols.map(i=>r[i])).join("\n"));
  return [...paths,...links];
}

export function sheetPlan(text:string,p:Project,library:SceneDefinition[]):PlanChat["proposal"] {
  if(!text.includes("\t")||!text.match(/time\s*(?:line|code)/i))return;
  const data=table(text);
  const h=data.findIndex(r=>r.some(c=>timeHeader.test(c))&&r.some(c=>/^phân đoạn/i.test(c)));
  if(h<0)return;
  const col=(re:RegExp)=>data[h].findIndex(c=>re.test(c));
  const time=col(timeHeader),name=col(/^phân đoạn/i),visuals=col(/^hình ảnh/i),
    voice=col(/^(voice(?:[\s-]*over)?\b|lời đọc)/i),screen=col(/^(highlight text|text on.screen|chữ màn hình)/i),codes=col(/^(nhóm phân cảnh|mã cảnh)/i);
  const caption=col(/^(eng\s*sub|phụ đề tiếng anh)/i);
  if([visuals,voice].includes(-1))throw new Error("Thiếu cột hình ảnh hoặc lời đọc.");
  const rows:PlanRow[]=[];
  let end=0;
  for(const r of data.slice(h+1)){
    if(!r[time] && r.some(c=>/^thông tin đăng tải$/i.test(c)))break;
    if(!r[time] && r.some(c=>/^lưu ý(?:\s|$)/i.test(c)))continue;
    if(!r[time]&&!r[codes]&&!r[voice]&&!r[name])continue;
    const match=r[time]?.match(/^(\d+(?:[.,]\d+)?)\s*s?\s*[-–—→]\s*(\d+(?:[.,]\d+)?)\s*s?$/i);
    const ms=(v:string)=>Math.round(Number(v.replace(",","."))*1000);
    if(!match||ms(match[1])!==end||ms(match[2])<=end)
      throw new Error("Kiểm tra timeline ở phân đoạn "+(rows.length+1)+". Các mốc giây phải liên tiếp từ 0.");
    const start=end;end=ms(match[2]);
    const parsed=planRowSchema.safeParse({name:r[name],visuals:r[visuals],voice:r[voice],onScreen:r[screen]??"",
      seconds:(end-start)/1000,...(caption>=0?{caption:r[caption]??""}:{}),
      ...(!r[codes]?{codes:"",byDescription:true}:{codes:r[codes].toUpperCase()})});
    if(!parsed.success)throw new Error("Kiểm tra dữ liệu phân đoạn "+(rows.length+1)+".");
    rows.push(parsed.data);
  }
  if(!rows.length)return;
  const slots=planSlots(rows,library);
  const duration=(end+(p.outro?p.outroDurationMs||0:0))/1000;
  if(rows.length>100||slots.length>200||duration<5||duration>600)throw new Error("Bảng vượt giới hạn 100 phân đoạn, 200 cảnh hoặc thời lượng 5–600 giây.");
  const ratio=data.slice(0,h).flat().join(" ").match(/\b(9:16|16:9|1:1)\b/)?.[1] as Project["ratio"]|undefined;
  return {rows,duration,ratio:ratio??p.ratio};
}

export function restoreSheet(p:Project,library:SceneDefinition[]) {
  for(const doc of p.briefDocuments??[]){
    if(!/Google Sheets|\.csv\b/i.test(doc.name))continue;
    const text=repairSheetText(doc.text);
    if(text===doc.text)continue;
    doc.text=text;
    if(!doc.enabled||p.planChat?.proposal||p.scenePlan?.length||p.beats.length)continue;
    try {
      const proposal=sheetPlan(text,p,library);
      if(proposal)p.planChat={turns:[],...p.planChat,proposal};
    } catch { /* Keep the readable document for manual correction. */ }
  }
  return p;
}
