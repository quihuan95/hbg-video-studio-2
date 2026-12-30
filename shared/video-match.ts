import type {PublishPost} from "./publishing";
const normalize=(s:string)=>s.normalize("NFC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const basename=(s:string)=>s.split(/[\\/]/).pop()||"";
/** Exact identifiers or exact names only. Ambiguous versions need a human choice. */
export function matchExport(file:string,posts:PublishPost[]):string|undefined{
  const stem=basename(file).replace(/\.[^.]+$/,"");
  const tokens=normalize(stem).split(" ");
  const base=file.replace(/\.[^.]+$/,"").normalize("NFC").toLowerCase();
  const exact=posts.filter(p=>p.bundle?.normalize("NFC").toLowerCase()===base);
  if(exact.length)return exact.length===1?exact[0].id:undefined;
  const ids=posts.filter(p=>stem.toLowerCase().includes(p.id.toLowerCase())||tokens.includes(p.id.slice(0,8).toLowerCase()));
  if(ids.length)return ids.length===1?ids[0].id:undefined;
  const names=posts.filter(p=>[p.title,p.projectName,basename(p.draftPath),basename(p.bundle??"")].some(n=>normalize(n).length>=4&&normalize(n)===normalize(stem)));
  return names.length===1?names[0].id:undefined;
}
