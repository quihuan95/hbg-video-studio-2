import test from "node:test";
import assert from "node:assert/strict";
import {backgroundPrompt,conceptSchema,headlineLayout,thumbnailDescription,thumbnailScript,thumbnailRequest,thumbnailFrames} from "../shared/thumbnail";
import {createProject} from "../shared/types";

test("thumbnail prefers the active cover description and preserves multiline cells",()=>{
  const p=createProject();
  p.briefDocuments=[
    {name:"Khác",enabled:false,text:"Thumbnail: Sai"},
    {name:"Kịch bản",enabled:true,text:'Title\tDescription\tMô tả thumbnail\nHạ Long\tDu lịch\t"Vịnh lúc hoàng hôn\nThuyền buồm"'},
  ];
  assert.equal(thumbnailDescription(p),"Vịnh lúc hoàng hôn\nThuyền buồm");
  p.briefDocuments[1].text="Mô tả ảnh bìa: Mặt biển xanh";
  assert.equal(thumbnailDescription(p),"Mặt biển xanh");
  p.briefDocuments[1].text="Title\tDescription\nHạ Long\tCảnh biển";
  assert.equal(thumbnailDescription(p),"Cảnh biển");
});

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

test("chat routes cover edits without treating script changes as thumbnail edits",()=>{
  assert.equal(thumbnailRequest("Đổi chữ thumbnail thành “ĐẸP NHẤT HÀNH TINH”")?.headline,"ĐẸP NHẤT HÀNH TINH");
  assert.equal(thumbnailRequest("Sửa chữ ngắn hơn",true)?.background,false);
  assert.equal(thumbnailRequest("Dùng cảnh 2 làm ảnh bìa")?.scene,2);
  assert.equal(thumbnailRequest("Đổi nền thumbnail sáng hơn")?.background,true);
  assert.equal(thumbnailRequest("Chỉnh thumbnail, giữ nguyên nền, chữ to hơn")?.background,false);
  assert.equal(thumbnailRequest("Tôi không ưng thumbnail này")?.background,true);
  assert.equal(thumbnailRequest("Sửa lời đọc cảnh 2",true),undefined);
  assert.equal(thumbnailRequest("Bạn thấy thumbnail thế nào?"),undefined);
  assert.equal(thumbnailRequest("Không đổi thumbnail"),undefined);
});

test("only usable cuts are offered for a real cover, with the original scene number",()=>{
  const p=createProject();
  p.assets=[{id:"a",name:"Gala.mp4",path:"Gala.mp4",kind:"video",durationMs:12000,width:1920,height:1080}];
  const beat={id:"b",voice:"",caption:"",overlay:"",assetId:"a",sourceInMs:5000,durationMs:4000};
  p.beats=[{...beat,id:"missing",missingFootage:{suggestedFootage:"",reason:"",reanalyzeSuggestion:""}},beat];
  const frames=thumbnailFrames(p);
  assert.deepEqual(frames.map(f=>[f.scene,f.seconds]),[[2,6.8]]);
});
