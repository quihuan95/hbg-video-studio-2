import type {Shot} from "./analyzer";
import {searchKey} from "./stock-labels";

const concepts=[
  ["doan khach","nhom khach","nhom nguoi","du khach","khach du lich","doan nguoi","tao dang nhom"],
  ["diem tham quan","tham quan","danh lam","di tich","kien truc truyen thong","cong kien truc","lau dai","den chua"],
  ["san bay","nha ga","quay lam thu tuc","hanh ly","khoi hanh"],
  ["an uong","am thuc","mon an","bua an","nha hang"],
  ["hop nhom","team building","tro choi tap the","hoat dong nhom"],
  ["khach san","luu tru","phong nghi"],
];
const noise=new Set("tai cac nhung cua cho trong ngoai tren duoi den voi va co o la tu nhieu mot the nhung nhanh theo nhac montage canh hinh quay cat video khung toan can trung goc".split(" "));
export function visualSearch(visual:string,codes:string[]=[]){
  const query=" "+searchKey(visual)+" ";
  const words=query.trim().split(" ").filter(Boolean);
  const terms=[...new Set(words.filter(w=>!noise.has(w)))];
  const pairs=[...new Set(words.slice(1).map((w,i)=>words[i]+" "+w).filter(pair=>pair.split(" ").every(w=>!noise.has(w))))];
  const groups=concepts.filter(g=>g.some(t=>query.includes(" "+t+" ")));
  const wanted=codes.map(c=>c.toUpperCase());
  return (shot:Shot,manual=false)=>{
    const s=shot.semantic;
    if(!s || shot.status!=="complete")return 0;
    const tags=s.tags.map(t=>t.trim().toUpperCase());
    const exact=tags.some(t=>wanted.includes(t));
    const text=" "+searchKey([s.description,s.setting,...s.subjects,...s.actions,...s.tags,...s.visualIntent??[],shot.confirmedContext].join(" "))+" ";
    const has=(w:string)=>text.includes(" "+w+" ");
    const hits=terms.filter(has).length;
    const phrases=pairs.filter(has).length;
    const synonyms=groups.filter(g=>g.some(has)).length;
    const evidence=phrases || synonyms || hits>=2 || (terms.length===1 && hits);
    // A different code in the same taxonomy requires manual selection.
    if(!manual && !exact && tags.some(t=>/^(SC|TR)\d+$/.test(t)&&wanted.some(c=>c.slice(0,2)===t.slice(0,2))))return 0;
    if(!evidence && !(exact && (manual || !terms.length || hits)))return 0;
    return (exact?6:0)+phrases*5+synonyms*6+hits;
  };
}
