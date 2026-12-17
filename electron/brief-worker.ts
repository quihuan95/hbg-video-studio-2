import {parentPort,workerData} from "node:worker_threads";
import type {BriefSource} from "../shared/types";

async function extract():Promise<BriefSource>{
  const data=Buffer.from(workerData.data);
  const kind=workerData.kind;
  const zipped=data[0]===80 && data[1]===75;
  const ole=data[0]===208 && data[1]===207;
  const word=kind==="doc"||kind==="docx"||
    (kind==="auto" && ((zipped && data.includes(Buffer.from("word/document.xml"))) || (ole && data.includes(Buffer.from("WordDocument","utf16le")))));
  if(word){
    const Word=require("word-extractor");
    const doc=await new Word().extract(data);
    const text=[doc.getBody(),doc.getTextboxes()].filter(Boolean).join("\n").trim();
    return {pages:[{name:"Word",text}]};
  }
  if(kind==="txt"||kind==="auto"&&!zipped&&!ole&&!data.includes(0)){
    return {pages:[{name:"Văn bản",text:new TextDecoder("utf-8",{fatal:true}).decode(data).trim()}]};
  }
  if(!zipped&&!ole&&kind!=="csv")throw new Error();
  const xlsx=await import("@e965/xlsx");
  const input=kind==="csv"?new TextDecoder("utf-8",{fatal:true}).decode(data):data;
  const book=xlsx.read(input,{type:kind==="csv"?"string":"buffer",cellFormula:false,cellHTML:false,bookVBA:false,raw:true});
  let length=0;
  const pages:BriefSource["pages"]=[];
  for(const [i,name] of book.SheetNames.entries()){
    if(book.Workbook?.Sheets?.[i]?.Hidden)continue;
    const sheet=book.Sheets[name];
    if(!sheet?.["!ref"])continue;
    const range=xlsx.utils.decode_range(sheet["!ref"]);
    if((range.e.r-range.s.r+1)*(range.e.c-range.s.c+1)>2000000)throw new Error();
    const text=xlsx.utils.sheet_to_csv(sheet,{FS:"\t",blankrows:false,strip:true,skipHidden:true}).trim();
    if(!text)continue;
    length+=text.length;
    if(length>2000000)throw new Error();
    pages.push({name,text});
  }
  return {pages};
}
extract().then(result=>parentPort!.postMessage(result)).catch(()=>parentPort!.postMessage(null));
