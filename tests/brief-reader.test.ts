import {test} from "node:test";
import assert from "node:assert/strict";
import {extractBrief,googleDocument,parseGoogleLink} from "../electron/brief-reader";
import {planIssue} from "../shared/plan-intent";
import {parsePlan,planPrompt,exportableProject} from "../electron/plan-chat";
import {createProject} from "../shared/types";
import {defaultLibrary} from "../shared/scene-library";

test("reject non Google URLs, login prompts, blocked links and private folders without authorization",async t=>{
  assert.throws(()=>parseGoogleLink("https://docs.google.com.example.com/document/d/abcdefghijkl/edit"));
  await assert.rejects(googleDocument("https://drive.google.com/drive/folders/abcdefghijk"),/Kết nối Google/);
  const url="https://docs.google.com/document/d/abcdefghijk/edit";
  for(const response of [new Response("",{status:403}),new Response("<html>Sign in</html>"),new Response(null,{status:302,headers:{location:"https://example.com/"}})]){
    const original=global.fetch;
    global.fetch=async()=>response;
    try{await assert.rejects(googleDocument(url),/quyền xem/);}finally{global.fetch=original;}
  }
});
test("private folder lists documents without downloading unrelated files",async t=>{
  const original=global.fetch;
  t.after(()=>{global.fetch=original;});
  let calls=0;
  global.fetch=async(url,options)=>{
    assert.equal(new Headers(options?.headers).get("Authorization"),"Bearer test");
    calls++;
    return Response.json(calls===1?{mimeType:"application/vnd.google-apps.folder"}:{files:[
      {name:"clip.mp4",id:"video11111111",mimeType:"video/mp4"},
      {name:"Kịch bản",id:"document11111",mimeType:"application/vnd.google-apps.document"}
    ]});
  };
  const data=await googleDocument("https://drive.google.com/drive/folders/abcdefghijk","test");
  assert.equal(data.files?.length,1);assert.equal(data.files?.[0].name,"Kịch bản");assert.equal(calls,2);
});
test("conversation preserves recent messages and leaves the proposal intact",()=>{
  const p=createProject();
  p.planChat={turns:[{request:"old message",reply:"old response"}]};
  assert.equal(planIssue("Hậu trường Gala"),"");
  assert.equal(planIssue("đâddsa"),"");
  assert.ok(planIssue("  "));
  assert.ok(planIssue("Làm video https://docs.google.com/document/d/abcdefghijk/edit"));
  assert.equal(planIssue("Tạo phân đoạn theo nội dung này"),"");
  const prompt=planPrompt(p,"Làm video Gala",defaultLibrary);
  assert.ok(prompt.includes("old message"));
  assert.ok(prompt.includes("old response"));
  const draft={duration:30,ratio:"9:16" as const,rows:[{name:"Gala",voice:"Test",visuals:"LED",seconds:30,codes:"SC05"}]};
  p.planChat.proposal=draft;
  const response=parsePlan(p,"Bạn nghĩ sao?",{intent:"chat",reply:"Mở bằng sân khấu nhé.",rows:[],duration:10,ratio:"16:9"},defaultLibrary);
  assert.deepEqual(response.proposal,draft);
  assert.equal(response.turns.at(-1)?.reply,"Mở bằng sân khấu nhé.");
  assert.equal(parsePlan(createProject(),"Xin chào",{intent:"chat",reply:"Chào bạn!",rows:[],duration:10,ratio:"16:9"},[]).proposal,undefined);
  assert.throws(()=>parsePlan(p,"test",{reply:"Đây là câu trả lời",rows:[],duration:30,ratio:"9:16"},defaultLibrary));
});

test("plan notes and selected attachments stay in their project; editing exports omit private context",()=>{
  const a=createProject(),b=createProject();
  a.projectNotes="private client";
  a.briefDraft="unsent message";
  a.briefDocuments=[{name:"Budget",text:"disabled document",enabled:false},{name:"Brief",text:"private document",enabled:true}];
  a.planChat={turns:["oldest","recent","A".repeat(601),"latest"].map(request=>({request,reply:"unused reply"}))};
  const first=JSON.parse(planPrompt(a,"edit",defaultLibrary,"shared style"));
  assert.deepEqual(first.recentConversation.map((t:{user:string})=>t.user),["recent","A".repeat(597)+"…","latest"]);
  assert.deepEqual(first.documents,[{name:"Brief",text:"private document"}]);
  assert.equal(first.projectNotes,a.projectNotes);
  assert.equal(first.globalRules,"shared style");
  const second=planPrompt(b,"edit",defaultLibrary,"shared style");
  assert.ok(second.includes("shared style"));
  for(const value of ["private client","private document","disabled document","unsent message","unused reply","latest"]){
    assert.ok(!second.includes(value));
    assert.ok(!JSON.stringify(exportableProject(a)).includes(value));
  }
});

test("script timestamps take priority over the previous target and count outro once",()=>{
  const project={...createProject(),outro:"end.mp4",outroDurationMs:3000};
  const rows=[5,11].map(seconds=>({seconds,name:"Gala",voice:"",visuals:"Sân khấu",onScreen:"",codes:"SC05"}));
  const plan=parsePlan(project,"Dựng theo kịch bản",{intent:"plan",reply:"Gala",duration:52,ratio:"9:16",rows},defaultLibrary);
  assert.equal(plan.proposal?.duration,19);
  assert.deepEqual(plan.proposal?.rows.map(r=>r.seconds),[5,11]);
});

import {restoreSheet,sheetPlan,sheetPaths,repairSheetText,sheetPublication,publicationRequest} from "../shared/sheet-plan";
test("restore old Google Sheets Vietnamese and read quoted multiline script without changing cuts",()=>{
  const text='Đà Lạt • 9:16\nSTT\tTimeline – thời gian dựng\tPhân đoạn\tHình ảnh / Source đề xuất\tVOICE OVER – lời đọc\tText on-screen\tNHÓM PHÂN CẢNH\tSOURCE\n01\t00–08s\tMở đầu\tĐồi thông\t"Chào, ""Đà Lạt"""\tTHƯ GIÃN\tTR01\t"ghi chú\nnguồn"\n02\t08–18s\tTrải nghiệm\tCà phê\tLời Việt\tĐI CHẬM\tTR08/TR10';
  const old=Buffer.from(text,"utf8").toString("latin1");
  assert.equal(repairSheetText(old),text);
  assert.equal(repairSheetText(text),text);
  const p=restoreSheet({...createProject(),ratio:"16:9",outro:"end.mp4",outroDurationMs:3033,briefDocuments:[{name:"Google Sheets · Sheet1",enabled:true,text:old}]},defaultLibrary);
  const proposal=p.planChat?.proposal;
  assert.equal(proposal?.duration,21.033);
  assert.equal(proposal?.ratio,"9:16");
  assert.deepEqual(proposal?.rows.map(r=>r.seconds),[8,10]);
  assert.equal(proposal?.rows[0].voice,'Chào, "Đà Lạt"');
  assert.equal(proposal?.rows[1].codes,"TR08/TR10");
  assert.throws(()=>sheetPlan(text.replace("08–18","09–18"),p,defaultLibrary),/timeline/);
  assert.throws(()=>sheetPlan(text.replace("TR01","TR99"),p,defaultLibrary),/TR99/);
});

test("Timecode script without codes, bilingual text, footage and publication footer",()=>{
  const text='9:16\n\tSTT\tTIMECODE\tPHÂN ĐOẠN\tVOICE-OVER (VI)\tHIGHLIGHT TEXT\tENG SUB\tHÌNH ẢNH / SOURCE\tSOURCE – SỰ KIỆN\n\t01\t00–05s\tHook\tLời Việt\t"CÙNG MENU\nKHÁC GIÁ"\tSame menu?\tQuầy tiệc\t"X:\\Tiệc\\T1\n""X:\\Tiệc\\clip.MOV"""\n\tTHÔNG TIN ĐĂNG TẢI\n\tTikTok – Title\t\t\tTên video';
  const proposal=sheetPlan(text,createProject(),defaultLibrary)!;
  assert.equal(proposal.rows.length,1);
  assert.equal(proposal.rows[0].caption,"Same menu?");
  assert.equal(proposal.rows[0].voice,"Lời Việt");
  assert.equal(proposal.rows[0].byDescription,true);
  assert.match(proposal.rows[0].onScreen!,/KHÁC GIÁ/);
  assert.deepEqual(sheetPaths(text),["X:\\Tiệc\\T1","X:\\Tiệc\\clip.MOV"]);
});


test("publication columns use the original cell text and ask before choosing among different rows",()=>{
  const sheet='\t\tTitle\tDes\n\t\tGala\t"Ngày 1\nNgày 2"\n\t\tHội nghị\t"Thông tin ""HBG"""';
  const request="Trong file kịch bản ban đầu title ở cột C và des ở cột D";
  assert.deepEqual(sheetPublication(sheet,publicationRequest(request)),{ambiguous:true});
  assert.deepEqual(sheetPublication(sheet,publicationRequest("dòng 3",request)),{fields:{postTitle:"Hội nghị",postDescription:'Thông tin "HBG"'}});
  assert.deepEqual(sheetPublication(sheet,publicationRequest("Lấy tiêu đề cột C, mô tả cột D, dòng 2")),{fields:{postTitle:"Gala",postDescription:"Ngày 1\nNgày 2"}});
  assert.equal(publicationRequest("Viết lại lời đọc dựa trên kịch bản"),undefined);
  assert.deepEqual(sheetPublication("Title\tDescription\nHBG\tMô tả"),{fields:{postTitle:"HBG",postDescription:"Mô tả"}});
  assert.deepEqual(sheetPublication("THÔNG TIN ĐĂNG TẢI\nYouTube – Title\t\tGala\nYouTube – Description\t\tHội nghị"),{fields:{postTitle:"Gala",postDescription:"Hội nghị"}});
});


test("Excel import keeps column letters, physical row numbers and hidden cells private",async()=>{
  const xlsx=await import("@e965/xlsx");
  const sheet=xlsx.utils.aoa_to_sheet([]);
  xlsx.utils.sheet_add_aoa(sheet,[["Title","Description"],[],["Gala","Giới thiệu"]],{origin:"C2"});
  sheet["!cols"]=[{hidden:true}];
  sheet.A2={t:"s",v:"Hidden value"};
  sheet["!ref"]="A2:D4";
  const book=xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book,sheet,"Kịch bản");
  const data=xlsx.write(book,{type:"buffer",bookType:"xlsx"});
  const text=(await extractBrief(data,"xlsx")).pages[0].text;
  assert.ok(!text.includes("Hidden value"));
  assert.deepEqual(sheetPublication(text,publicationRequest("title cột C, des cột D, dòng 4")),{fields:{postTitle:"Gala",postDescription:"Giới thiệu"}});
});


test("private Sheets reads only the requested tab and refuses a missing gid",async t=>{
  const original=global.fetch;
  t.after(()=>{global.fetch=original;});
  const calls:string[]=[];
  global.fetch=async(url,options)=>{
    assert.equal(new Headers(options?.headers).get("Authorization"),"Bearer test");
    calls.push(String(url));
    return String(url).includes("/values/")?Response.json({values:[["Hình ảnh","Lời đọc"],["Sydney","Cảnh một\nCảnh hai"]]})
      :Response.json({sheets:[{properties:{sheetId:0,title:"Tab khác"}},{properties:{sheetId:15,title:"Pháo hoa"}}]});
  };
  const link="https://docs.google.com/spreadsheets/d/abcdefghijk/edit#gid=";
  const result=await googleDocument(link+"15","test");
  assert.equal(result.pages[0].name,"Pháo hoa");
  assert.equal(result.pages[0].text,'Hình ảnh\tLời đọc\nSydney\t"Cảnh một\nCảnh hai"');
  assert.ok(decodeURIComponent(calls[1]).includes("/values/'Pháo hoa'"));
  await assert.rejects(googleDocument(link+"3","test"),/Không tìm thấy tab/);
  assert.equal(calls.length,3);
});
