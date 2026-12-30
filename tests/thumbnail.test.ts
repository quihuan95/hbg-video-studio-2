import test from "node:test";
import assert from "node:assert/strict";
import {backgroundPrompt,conceptSchema,headlineLayout,thumbnailScript} from "../shared/thumbnail";
import {createProject} from "../shared/types";

test("thumbnail uses the active script and leaves headline and logo out of the image request",()=>{
  const p=createProject();
  p.briefDocuments=[{name:"Bỏ qua",enabled:false,text:"Khác"},{name:"Kịch bản",enabled:true,text:"Pháo hoa năm mới"}];
  assert.equal(thumbnailScript(p),"Pháo hoa năm mới");
  const concept=conceptSchema.parse({brand:"The HBG Tourist",topic:"Pháo hoa",format:"top_list",headline_lines:["Câu đã duyệt"],
    hero_visual:"Sydney",supporting_visuals:["Singapore","Dubai","Paris","Bangkok"],layout:"hero_top",palette:["#FFD34D"],
    image_mode:"illustrative_ai",constraints:["No year"],logo_mode:"none",requires_reference:false,missing:""});
  const prompt=backgroundPrompt(concept);
  assert.ok(prompt.includes("No year")&&prompt.includes("Singapore")&&!prompt.includes("Câu đã duyệt"));
  assert.ok(!conceptSchema.safeParse({...concept,logo_mode:"draw"}).success);
});

test("Vietnamese headline fits the safe width without dropping accents or replacing words",()=>{
  const measure=(text:string,size:number)=>text.length*size*.6;
  const headline="5 QUỐC GIA\nCÓ PHÁO HOA\nĐẸP NHẤT HÀNH TINH";
  const layout=headlineLayout(headline.normalize("NFD"),measure);
  assert.equal(layout.lines.join("\n"),headline);
  assert.ok(layout.lines.every((line,i)=>measure(line,layout.size*(i?1:1.1))<=920));
  assert.throws(()=>headlineLayout("A".repeat(120),measure),/quá dài/);
});
