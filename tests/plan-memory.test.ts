import {test} from "node:test";
import assert from "node:assert/strict";
import {classifyNotes,addNotes,previousPlans,memoryOnly} from "../shared/plan-memory";
import {createProject} from "../shared/types";

test("split durable preferences and local constraints without copying arbitrary text into global rules",()=>{
  const r=classifyNotes("Từ giờ luôn dùng giọng tự nhiên. Riêng Gala này không quay khách VIP.");
  assert.deepEqual(r.global,["Giọng kể tự nhiên."]);
  assert.deepEqual(r.project,["Riêng Gala này không quay khách VIP"]);
  assert.equal(classifyNotes("Riêng dự án này luôn dùng giọng tự nhiên").global.length,0);
  assert.equal(classifyNotes("Dựng mới video 30 giây").global.length,0);
  assert.deepEqual(classifyNotes("Tôi thích giọng trang trọng cho ACME").global,["Giọng kể trang trọng."]);
  assert.equal(addNotes("Giọng kể tự nhiên.",["Giọng kể gần gũi."]),"Giọng kể gần gũi.");
  assert.ok(memoryOnly("Từ giờ luôn để tỉ lệ 9:16"));
  assert.ok(!memoryOnly("Tôi thích cà phê"));
  assert.ok(!memoryOnly("Mình thích giọng tự nhiên, bạn thấy sao?"));
  assert.ok(!memoryOnly("Từ giờ luôn để tỉ lệ 9:16. Làm video Gala"));
});
test("use only structure from an explicitly referenced previous plan; no private data or ambiguous guesses",()=>{
  const a=createProject(),b=createProject();
  a.title="Gala Hà Nội";a.projectNotes="private notes";
  a.scenePlan=[{name:"Intro",voice:"private voice",codes:"SC05 → SC04",seconds:6,visuals:"private images"}];
  assert.equal(previousPlans("Giọng kể cho video này",b.id,[a]),null);
  const picked=previousPlans("Dựng giống video Gala lần trước",b.id,[b,a])?.match;
  assert.equal(picked?.id,a.id);
  assert.ok(picked?.style.includes("SC05→SC04"));
  assert.ok(!picked?.style.includes("private"));
  assert.ok(!previousPlans("Dựng giống video Gala lần trước",b.id,[a,{...a,id:"other"}])?.match);
  assert.equal(previousPlans("Dựng giống video Gala lần trước",a.id,[a])?.options.length,0);
});

import {PlanningSkills} from "../electron/planning-skills";
import {promises as fs} from "node:fs";
import path from "node:path";
import os from "node:os";

test("Markdown skills survive restart, separate project data, and reject invented or sensitive notes",async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"hbg-memory-"));
  t.after(()=>fs.rm(dir,{force:true,recursive:true}));
  const first=new PlanningSkills(dir),a=createProject(),b=createProject();
  const prefs=await first.open(a,"Từ giờ luôn dùng video dọc");
  assert.ok(prefs.only);
  await prefs.commit();
  const entry=await first.open(a,"Dựng video Gala. Chỉ lấy sân khấu ngoài trời. Email abc@example.com");
  await entry.commit(["Chỉ lấy sân khấu ngoài trời","Thông tin từ tài liệu","Email abc@example.com"]);
  const next=new PlanningSkills(dir);
  const here=await next.open(a,"");
  assert.equal(here.globalRules,"Tỉ lệ mặc định 9:16.");
  assert.equal(here.projectRules,"Chỉ lấy sân khấu ngoài trời");
  const other=await next.open(b,"Từ nay luôn dùng video ngang");
  assert.equal(other.projectRules,"");
  await other.commit();
  assert.equal((await next.open(a,"")).globalRules,"Tỉ lệ mặc định 16:9.");
  const file=path.join(dir,"planning-skills","global","SKILL.md");
  await fs.appendFile(file,"- Phụ đề tiếng Anh.\n");
  assert.ok((await next.open(b,"")).globalRules.includes("Phụ đề tiếng Anh."));
  await next.remove(a.id);
  assert.equal((await next.open(a,"")).projectRules,"");
});
