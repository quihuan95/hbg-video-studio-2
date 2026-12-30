import test from "node:test";
import assert from "node:assert/strict";
import {repairFootagePlan,checkPicks,footageContext,footageOptions} from "../electron/footage-plan";
import {wantsFootage,wantsProjectFootage} from "../shared/plan-intent";
import {createProject} from "../shared/types";
import {defaultLibrary} from "../shared/scene-library";
import {analysisCounts, type Shot} from "../shared/analyzer";

test("Rewrite only uses eligible portions of project footage and keeps paths local",async()=>{
  const p=createProject();
  p.assets=[{id:"a",path:__filename,name:"private.mp4",kind:"video",durationMs:8000,width:640,height:360}];
  const s={id:"s",file:__filename,startMs:0,endMs:9000,hash:"private",sceneId:"group",status:"complete",
    semantic:{description:"LED",quality:"good",tags:["SC04"],actions:[]}} as unknown as Shot;
  const list=await footageOptions(p,[s,{...s,id:"outside",file:"other.mov"},{...s,id:"pending",status:"pending"}],
    defaultLibrary,(_,at,len)=>at<2000 && at+len>0?{startMs:0,endMs:2000}:undefined);
  assert.equal(list.length,1);
  assert.equal(list[0].startMs,2000);
  assert.equal(list[0].maxMs,6000);
  const context=footageContext(p,list);
  assert.ok(!JSON.stringify(context).includes("private"));
  assert.ok(!JSON.stringify(context).includes(__filename));
  const row={name:"LED",seconds:6,voice:"test",visuals:"LED",codes:"SC04"};
  checkPicks(p,[row],list,list);
  assert.throws(()=>checkPicks(p,[{...row,seconds:6.1}],list,list));
  assert.throws(()=>checkPicks(p,[{...row,codes:"SC01"}],list,list));
  assert.throws(()=>checkPicks(p,[row,row],[list[0],list[0]],list),/trùng/);
  assert.equal((await footageOptions(p,[s],defaultLibrary,()=>({startMs:3000,endMs:4000}))).length,0);
});
test("Recognize requests about existing footage separately from normal chat",()=>{
  assert.ok(wantsFootage("Sửa kịch bản để tận dụng triệt để footage"));
  assert.ok(wantsFootage("viet lai theo tu lieu da nhap"));
  assert.ok(!wantsFootage("Bạn thấy lời thoại thế nào?"));
  for(const request of ["Tôi muốn dùng footage có trong dự án rồi","Chỉ dùng footage đã nhập","Chọn các clip có sẵn trong dự án"]){
    assert.ok(wantsProjectFootage(request));
    assert.ok(wantsFootage(request));
  }
  assert.ok(!wantsFootage("Dự án có những footage nào?"));
  assert.ok(!wantsProjectFootage("Sửa lời đọc cho ngắn hơn."));
});

test("Two imports only count matching completed analysis, even after moving media",()=>{
  const hash="a".repeat(64);
  const first={id:"a",path:"a.mp4",name:"a.mp4",kind:"video" as const,durationMs:8000,width:640,height:360,thumbnail:hash+".jpg"};
  const assets=[first,{...first,id:"b",path:"b.mp4",thumbnail:undefined},{...first,id:"c",path:"c.mp4",thumbnail:undefined,placeholder:true}];
  const shot={file:"old.mp4",hash,status:"complete",semantic:{quality:"good"}} as unknown as Shot;
  const others:Shot[]=[{...shot,hash:"different",file:"a.mp4"},{...shot,hash:"other",file:"c.mp4"},{...shot,status:"pending"}];
  assert.deepEqual(analysisCounts(assets,others),{files:2,analyzedFiles:0,complete:0,usable:0});
  assert.deepEqual(analysisCounts(assets,[...others,shot]),{files:2,analyzedFiles:1,complete:1,usable:1});
});

test("Repair an overlong fifth scene from unused matching shots and keep all words",()=>{
  const p=createProject();
  const options=[3,3,3,3,2,3].map((seconds,i)=>({
    assetId:"a",startMs:i*5000,maxMs:seconds*1000,hash:"h",group:"g"+i,shotId:"s"+i,
    description:"room",codes:["SC05"]
  }));
  const rows=options.slice(0,5).map((_,i)=>({name:"test",seconds:i===4?5:3,codes:"SC05",voice:"one two three four five",visuals:"room",onScreen:"Title"}));
  const result=repairFootagePlan(p,rows,options.slice(0,5),options);
  assert.deepEqual(result.changed,[5]);
  assert.equal(result.duration,17);
  assert.equal(result.rows.length,6);
  assert.equal(result.rows.slice(4).map(r=>r.voice).join(" "),rows[4].voice);
  assert.equal(result.rows[5].onScreen,"");
  assert.equal(new Set(result.picks.map(c=>c!.shotId)).size,6);
  assert.deepEqual(result.missing,[]);
  const applied=repairFootagePlan(p,result.rows,result.picks,options,false);
  assert.deepEqual(applied.rows,result.rows);
  assert.deepEqual(applied.picks,result.picks);
  const duplicate=repairFootagePlan(p,rows,[options[0],options[0],...options.slice(2,5)],options);
  assert.deepEqual(duplicate.missing,[]);
  assert.equal(new Set(duplicate.picks.map(c=>c!.shotId)).size,6);
});
test("Prefer a full matching replacement and keep the rest even if a code is unavailable",()=>{
  const p=createProject();
  const c={assetId:"a",startMs:0,maxMs:2000,hash:"h",group:"g",shotId:"s",description:"room",codes:["SC05"]};
  const alt={...c,startMs:4000,maxMs:6000,group:"other",shotId:"t"};
  const row={name:"test",seconds:5,codes:"SC05",voice:"hello",visuals:"room"};
  const result=repairFootagePlan(p,[row,{...row,codes:"TR13"}],[c,undefined],[c,alt]);
  assert.equal(result.picks[0]?.shotId,"t");
  assert.equal(result.picks[1],null);
  assert.deepEqual(result.missing,[2]);
  assert.equal(result.duration,10);
  const shorter=repairFootagePlan(p,[row,{...row,seconds:6}],[c,alt],[c,alt]);
  assert.equal(shorter.duration,8);
  assert.equal(shorter.rows[0].seconds,2);
});
