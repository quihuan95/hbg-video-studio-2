import {planRowSchema,planSlots,type SceneDefinition,type PlanRow} from "./scene-library";
import type {Project,PlanChat} from "./types";

// Old CSV snapshots stored UTF-8 bytes as individual Latin-1 characters.
export function repairSheetText(text:string) {
  if(!/[ÃÄÂâá][\x80-\xbf]/.test(text)||/[^\x00-\xff]/.test(text))return text;
  try {
    const bytes=Uint8Array.from(text,c=>c.charCodeAt(0));
    return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  } catch {return text;}
}

// sheet_to_csv uses tabs, doubled quotes and quoted multiline cells.
function table(text:string) {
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

export function sheetPlan(text:string,p:Project,library:SceneDefinition[]):PlanChat["proposal"] {
  if(!text.includes("\t")||!text.match(/timeline/i))return;
  const data=table(text);
  const h=data.findIndex(r=>r.some(c=>/^timeline/i.test(c))&&r.some(c=>/^phân đoạn/i.test(c)));
  if(h<0)return;
  const col=(re:RegExp)=>data[h].findIndex(c=>re.test(c));
  const time=col(/^timeline/i),name=col(/^phân đoạn/i),visuals=col(/^hình ảnh/i),
    voice=col(/^(voice\s*over|lời đọc)/i),screen=col(/^(text on.screen|chữ màn hình)/i),codes=col(/^(nhóm phân cảnh|mã cảnh)/i);
  if([visuals,voice,codes].includes(-1))throw new Error("Thiếu cột hình ảnh, lời đọc hoặc nhóm phân cảnh.");
  const rows:PlanRow[]=[];
  let end=0;
  for(const r of data.slice(h+1)){
    if(!r[time]&&!r[codes]&&!r[voice]&&!r[name])continue;
    const match=r[time]?.match(/^(\d+(?:[.,]\d+)?)\s*s?\s*[-–—→]\s*(\d+(?:[.,]\d+)?)\s*s?$/i);
    const ms=(v:string)=>Math.round(Number(v.replace(",","."))*1000);
    if(!match||ms(match[1])!==end||ms(match[2])<=end)
      throw new Error("Kiểm tra timeline ở phân đoạn "+(rows.length+1)+". Các mốc giây phải liên tiếp từ 0.");
    const start=end;end=ms(match[2]);
    const parsed=planRowSchema.safeParse({name:r[name],visuals:r[visuals],voice:r[voice],onScreen:r[screen]??"",
      seconds:(end-start)/1000,codes:r[codes]?.toUpperCase()});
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
