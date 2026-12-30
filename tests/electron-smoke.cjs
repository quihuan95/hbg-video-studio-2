// Offline integration check: generated fixtures only; no provider API calls.
const { app, BrowserWindow, dialog } = require("electron");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const root = path.resolve(__dirname, "..");
const work = path.join(root, ".local", "smoke", randomUUID());
const fixtures = path.join(work, "footage");
fs.mkdirSync(fixtures, { recursive: true });
const ffmpeg = require.resolve("@ffmpeg-installer/win32-x64/ffmpeg.exe");
function ff(args) {
  const r = spawnSync(ffmpeg, ["-y", ...args], { windowsHide: true });
  if (r.status !== 0) throw new Error(r.stderr.toString());
}
const image = path.join(fixtures, "ảnh thử nghiệm.png");
const video = path.join(fixtures, "video thử nghiệm.mp4");
const audio = path.join(work, "voice.mp3");
const longAudio = path.join(work, "voice-long.mp3");
const background = path.join(work, "music.wav");
ff(["-f", "lavfi", "-i", "sine=frequency=440:duration=9", longAudio]);
ff(["-f", "lavfi", "-i", "sine=frequency=220:duration=1", background]);
const outro = path.join(work, "outro.mp4");
const outroSilent = path.join(work, "outro-silent.mp4");
ff([
  "-f",
  "lavfi",
  "-i",
  "color=c=yellow:s=640x360:r=24:d=1",
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=880:sample_rate=44100:duration=1",
  "-c:v",
  "libx264",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-ac",
  "1",
  "-shortest",
  outro,
]);
ff(["-i", outro, "-an", "-c:v", "copy", outroSilent]);
ff([
  "-f",
  "lavfi",
  "-i",
  "color=c=0x163f65:s=320x568:d=1",
  "-frames:v",
  "1",
  image,
]);
ff([
  "-f",
  "lavfi",
  "-i",
  "testsrc=size=320x568:rate=30",
  "-t",
  "6",
  "-pix_fmt",
  "yuv420p",
  video,
]);
ff(["-f", "lavfi", "-i", "sine=frequency=440:duration=4", audio]);
fs.writeFileSync(path.join(fixtures, "broken.mp4"), "invalid footage");
app.setPath("userData", path.join(work, "userdata"));
fs.mkdirSync(app.getPath("userData"), { recursive: true });
const project = {
  version: 1,
  id: randomUUID(),
  title: "Kiểm tra offline",
  category: "event",
  objective: "",
  audience: "",
  duration: 5,
  ratio: "9:16",
  cta: "",
  hotline: "",
  assets: [
    {
      id: "test-image",
      name: "ảnh thử nghiệm.png",
      path: image,
      kind: "image",
      durationMs: 4000,
      width: 320,
      height: 568,
    },
  ],
  beats: [
    {
      id: "b1",
      voice: "Xin chào HBG",
      caption: "Hello HBG",
      overlay: "THE HBG",
      assetId: "test-image",
      sourceInMs: 0,
      durationMs: 5000,
    },
  ],
  flags: [],
  musicPath: background,
  logo: image,
  voicePath: audio,
  voiceSignature: JSON.stringify(["Xin chào HBG"]),
  voiceDurationMs: 4000,
  captionCues: [{ startMs: 0, endMs: 3900, text: "Hello HBG" }],
  updatedAt: new Date().toISOString(),
};
fs.writeFileSync(
  path.join(app.getPath("userData"), "projects.json"),
  JSON.stringify([{...project,brandApplied:true,outro,outroDurationMs:1000,duration:6}]),
);
const xlsx=require("@e965/xlsx");
const briefFile=path.join(work,"brief.xlsx");
const workbook=xlsx.utils.book_new();
xlsx.utils.book_append_sheet(workbook,xlsx.utils.aoa_to_sheet([["Không gửi nội dung này"]]),"Khác");
xlsx.utils.book_append_sheet(workbook,xlsx.utils.aoa_to_sheet([["Làm video Gala"]]),"Kịch bản");
xlsx.writeFile(workbook,briefFile);
let saveCount = 0;
dialog.showOpenDialog = async (_parent, options) => ({
  canceled: false,
  filePaths: [options.filters?.[0]?.extensions.includes("xlsx") ? briefFile : options?.properties?.includes("openFile") ? video : fixtures],
});
dialog.showSaveDialog = async () => ({
  canceled: false,
  filePath: path.join(work, ++saveCount === 1 ? "timeline.json" : "result.mp4"),
});
let classifyCalls = 0;
let testingProjectImage = false;
let guidedAsset;
const guide = "Vận hành thiết bị: tay thao tác trên bàn điều khiển";
const reply = value => Response.json({output:[{content:[{type:"output_text", text:JSON.stringify(value)}]}]});
let voiceRequests = 0;
let chatCalls=0,captionCalls=0;
let rewriteRequests = 0;
let rewriteQueue=[];
let updateChecks=0;
let feedbackReport;
process.env.HBG_FEEDBACK_URL = "https://feedback-test.example";
process.env.HBG_FEEDBACK_CODE = "test-feedback-access-code-0000";
const originalFetch = global.fetch;
global.fetch = async (url, options) => {
  if (String(url) === "https://feedback-test.example/reports") {
    assert.equal(options.headers.Authorization, "Bearer test-feedback-access-code-0000");
    feedbackReport = JSON.parse(options.body);
    return Response.json({ id: feedbackReport.id }, { status: 202 });
  }
  if(String(url)==="https://github.com/quihuan95/hbg-video-studio-2/releases/latest/download/hbg-update.json"){updateChecks++;return new Response("",{status:404});}
  if(String(url)==="https://docs.google.com/document/d/ConfigExample01/export?format=txt")return new Response('{"reuse":{"reuseDays":30}}');
  if(String(url)==="https://drive.usercontent.google.com/download?id=ConfigExample02&export=download")return new Response('{"voiceModel":"eleven_multilingual_v2"}');
  if (String(url)==="https://docs.google.com/document/d/ExampleDoc13/export?format=txt")return new Response("Nội dung Docs");
  if (String(url)==="https://docs.google.com/spreadsheets/d/ExampleSheet13/export?format=csv&gid=123")return new Response("TR01,Đà Lạt cuối năm – đồi thông");
  if (String(url)==="https://drive.usercontent.google.com/download?id=ExampleFile13&export=download")return new Response(fs.readFileSync(briefFile));
  if (String(url) === "https://api.openai.com/v1/responses") {
    const body = JSON.parse(options.body);
    if(body.text?.format?.schema?.properties?.captions){
      captionCalls++;
      const prompt=body.input[0].content[0].text;
      assert.ok(!prompt.includes("Giữ nguyên"));
      return reply({captions:["Hello HBG"]});
    }
    if(body.text?.format?.schema?.properties?.matches){
      const parts=body.input[0].content;
      assert.equal(parts.length,1);
      const {query,library}=JSON.parse(parts[0].text);
      assert.equal(query,"san bay");
      assert.equal(library.length,20);
      assert.ok(library.every(r=>r.length===4 && r[0].startsWith("TR")));
      return reply({matches:["TR04","TR04","SC01"]});
    }
    if(body.text?.format?.schema?.properties?.rows){
      chatCalls++;
      const parts=body.input[0].content;
      assert.equal(parts.length,1);
      assert.equal(parts[0].type,"input_text");
      assert.ok(!parts[0].text.includes(video));
      assert.ok(!parts[0].text.includes("Không gửi nội dung này"));
      const c=JSON.parse(parts[0].text.split("\n").pop());
      if(c.footage){
        assert.equal(c.footage.timeline[0].missing,true);
        const available=c.footage.available[0];
        assert.ok(available.codes.includes("SC05"));
        assert.ok(available.maxSeconds>=5);
        assert.ok(body.text.format.schema.properties.rows.items.properties.shot);
        return reply({intent:"plan",reply:"Đổi sang không gian.",projectRules:[],duration:5,ratio:"9:16",
          rows:[{name:"Đã thay",seconds:7,codes:"SC05",shot:available.shot,visuals:"Góc rộng",voice:"Xin chào HBG",onScreen:"HBG"}]});
      }
      assert.equal(c.globalRules,"Giọng kể tự nhiên.");
      assert.equal(c.projectNotes,chatCalls===1?undefined:"Gala cuối năm");
      assert.equal(c.documents.length,1);
      assert.equal(c.documents[0].text,"Làm video Gala");
      if(chatCalls===2){
        assert.deepEqual(c.recentConversation,[{user:"Gala cuối năm",assistant:"Đã phác thảo video Gala."}]);
        assert.ok(!("turns" in c));
        assert.ok("reply" in body.text.format.schema.properties);
        assert.equal(body.max_output_tokens,4096);
        assert.ok(body.instructions.includes("Trò chuyện tự nhiên"));
        assert.equal(c.rows[0].name,"Gala");
        assert.equal(c.request,"Sửa tên thành Hậu trường");
      }
      if(c.request==="Bạn thấy mở đầu thế nào?"){
        assert.equal(c.recentConversation.at(-1).assistant,"Đã sửa tên.");
        return reply({intent:"chat",reply:"Mình thích mở bằng cảnh lên đèn.",projectRules:[],rows:[],duration:60,ratio:"1:1"});
      }
      return reply({intent:"plan",reply:chatCalls===1?"Đã phác thảo video Gala.":"Đã sửa tên.",projectRules:["Gala cuối năm","Không gửi nội dung này"],duration:c.outroSeconds+5,ratio:"9:16",
        rows:[{name:chatCalls===1?"Gala":"Hậu trường",seconds:5,voice:"Xin chào HBG",visuals:"Kiểm tra đường truyền ảnh",codes:"SC05",onScreen:"HBG"}]});
    }
    if (body.text?.format?.name === "shot_analysis") {
      classifyCalls++;
      const parts = body.input[0].content;
      assert.equal(parts.filter(part => part.type === "input_image").length, testingProjectImage ? 1 : 2);
      if (!testingProjectImage) assert.deepEqual(parts.filter(part => part.type === "input_text").slice(1).map(part => part.text),
        ["Grid 1/2: timestampMs=[500,1500,2500,3500]", "Grid 2/2: timestampMs=[4500,5500]"]);
      const libraryMode = parts[0].text.includes("SC05:");
      assert.ok(libraryMode || parts[0].text.includes(guide));
      if (libraryMode) assert.ok(parts[0].text.includes("tháo dỡ sau sự kiện"));
      return reply({description:"Kiểm tra đường truyền ảnh", tags:[testingProjectImage ? "SC12" : libraryMode ? "SC05" : "Vận hành thiết bị"], subjects:[], actions:[], setting:"", angle:"wide", cameraMotion:"unknown", quality:"good", visualIntent:[], uncertainties:[], needsReview:false, complexAction:false, contradiction:false});
    }
    if (guidedAsset && (body.input[0].content[0].text.includes(guide) || body.input[0].content[0].text.includes("Kế hoạch:"))) {
      assert.ok(body.input[0].content[0].text.includes(guidedAsset.id));
      return reply({beats:[{id:"guided", voice:"Xin chào HBG", caption:"Hello HBG", sceneDescription:"Thiết bị", assetId:guidedAsset.id, durationMs:5000, sourceInMs:0}], flags:[], missingFootage:[]});
    }
    rewriteRequests++;
    const prompt = JSON.parse(options.body).input[0].content[0].text;
    const text = rewriteQueue.shift() || (prompt.includes("rút gọn câu")
      ? "Xin chào HBG"
      : "Xin chào HBG. Đây là lời đọc được cân theo thời lượng.");
    return new Response(
      JSON.stringify({
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  beats: [
                    {
                      id: "b1",
                      voice: text,
                      caption: "A narration fitted to the video.",
                    },
                  ],
                }),
              },
            ],
          },
        ],
      }),
      { status: 200 },
    );
  }
  if (String(url).startsWith("https://api.elevenlabs.io/v1/text-to-speech/")) {
    voiceRequests++;
    const text = JSON.parse(options.body).text;
    const chars = [...text];
    const longer = text.length > 20;
    const voicedMs = longer ? 8.6 : 3.6;
    return new Response(
      JSON.stringify({
        audio_base64: fs
          .readFileSync(longer ? longAudio : audio)
          .toString("base64"),
        alignment: {
          characters: chars,
          character_start_times_seconds: chars.map(
            (_, i) => (i * voicedMs) / chars.length,
          ),
          character_end_times_seconds: chars.map(
            (_, i) => ((i + 1) * voicedMs) / chars.length,
          ),
        },
        normalized_alignment: {
          characters: [..."Xin chào The HBG"],
          character_start_times_seconds: [],
          character_end_times_seconds: [],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return originalFetch(url, options);
};
require(
  process.argv.includes("--packaged-code")
    ? path.join(
        root,
        process.argv
          .find((arg) => arg.startsWith("--package-dir="))
          ?.slice("--package-dir=".length) || "release",
        "win-unpacked/resources/app.asar/dist-electron/electron/main.js",
      )
    : "../dist-electron/electron/main.js",
);
const timeout = setTimeout(() => {
  console.error("Smoke test timeout");
  app.exit(1);
}, 90000);
app.on("browser-window-created", (_event, window) => {
  window.webContents.once("did-finish-load", async () => {
    try {
      const waitFor = (expression) =>
        window.webContents.executeJavaScript(
          `new Promise((resolve, reject) => { const started = Date.now(); const timer = setInterval(() => { if (${expression}) { clearInterval(timer); resolve(true); } else if(Date.now() - started > 5000) { clearInterval(timer); reject(new Error('UI readiness timeout '+${JSON.stringify(expression)})); } }, 20); })`,
        );
      const feedbackUi = code => window.webContents.executeJavaScript(code, true);
      await feedbackUi(`Array.from(document.querySelectorAll('.sidebar button')).find(b=>b.innerText.includes('Báo lỗi / Đề xuất tính năng')).click()`);
      await waitFor("document.querySelector('.feedback-form button[type=submit]')?.disabled === false");
      assert.ok(await feedbackUi("document.querySelector('.feedback-dialog')?.open"));
      await feedbackUi(`(() => {
        const form = document.querySelector('.feedback-form');
        const title = form.querySelector('input:not([type])');
        const description = form.querySelector('textarea');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(title, 'Lỗi xuất thử');
        title.dispatchEvent(new Event('input', { bubbles: true }));
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(description, 'Nội dung thử có sk_exampleabcdefghijkl');
        description.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await feedbackUi("document.querySelector('.feedback-form').requestSubmit()");
      for (let i = 0; i < 30 && !feedbackReport; i++) await new Promise(resolve => setTimeout(resolve, 30));
      assert.equal(feedbackReport?.title, "Lỗi xuất thử");
      assert.doesNotMatch(feedbackReport.description, /sk_example/);
      assert.equal(feedbackReport.version, require("../package.json").version);
      await feedbackUi("document.querySelector('.feedback-dialog .modal-header button').click()");
      console.log("PASS: feedback dialog sends a sanitized report through Electron IPC");
      if (process.argv.includes("--feedback-only")) { clearTimeout(timeout); app.exit(0); return; }
      await waitFor("document.querySelector('.logo-preview img')?.naturalWidth>0 && document.querySelector('.outro-preview')?.readyState>=2");
      await window.webContents.executeJavaScript("document.querySelector('.outro-preview').play()",true);
      await waitFor("document.querySelector('.outro-preview').currentTime>0.05");
      await window.webContents.executeJavaScript("document.querySelector('.outro-preview').pause()");
      assert.ok(await window.webContents.executeJavaScript("document.querySelectorAll('.ratios button').length===3 && !document.body.innerText.includes('Thời lượng mục tiêu')"));
      assert.ok(await window.webContents.executeJavaScript("['logo','outro'].every(kind=>document.querySelector('.'+kind+'-preview').closest('.brand-asset').querySelector('.brand-remove').ariaLabel.includes(kind)) && !document.querySelector('.brand-actions')"));
      console.log("PASS: logo loaded, outro played and ratio-only settings");
      await waitFor(
        `document.querySelector('.sidebar')?.innerText.includes('Kiểm tra offline')`,
      );
      assert.ok(
        (
          await window.webContents.executeJavaScript("document.body.innerText")
        ).includes("Tạo câu chuyện tiếp theo"),
      );
      await window.webContents.executeJavaScript(
        `Array.from(document.querySelectorAll('.workflow button')).find(b => b.textContent.includes('Kịch bản')).click()`,
      );
      await waitFor(`document.querySelectorAll('.beat-editor').length === 1`);
      await window.webContents.executeJavaScript(
        `Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Thêm cảnh')).click()`,
      );
      await waitFor(`document.querySelectorAll('.beat-editor').length === 2`);
      assert.equal(
        await window.webContents.executeJavaScript(
          `document.querySelectorAll('.beat-editor').length`,
        ),
        2,
      );
      const loaded = await window.webContents.executeJavaScript(
        "window.studio.load()",
      );
      assert.equal(loaded.length, 1);
      const settings = await window.webContents.executeJavaScript(
        "window.studio.settings()",
      );
      assert.equal(settings.openaiConfigured, false);
      assert.equal("openaiKey" in settings, false);
      await window.webContents.executeJavaScript(
        `window.studio.saveSettings(${JSON.stringify({ openaiKey: "", elevenKey: "offline-test-only", model: "gpt-4.1-mini", voiceId: "offline-voice", voiceModel: "eleven_multilingual_v2" })})`,
      );
      const voiced = await window.webContents.executeJavaScript(
        `window.studio.voice(${JSON.stringify(project)})`,
      );
      assert.ok(voiced.voicePath);
      assert.ok(Math.abs(voiced.voiceDurationMs-4000)<100);
      assert.equal(voiced.beats[0].durationMs,voiced.voiceDurationMs);
      assert.deepEqual(fs.readFileSync(voiced.voicePath),fs.readFileSync(audio));
      assert.ok(voiced.captionCues[0].endMs < 4800);
      assert.equal(voiced.captionCues[0].text, "Hello HBG");
      await window.webContents.executeJavaScript(
        `window.studio.voice(${JSON.stringify(project)})`,
      );
      assert.equal(
        voiceRequests,
        1,
        "Repeat voice must use persisted response cache",
      );
      console.log(
        "PASS: original alignment preferred, repeat voice uses cache without another provider request",
      );
      const assets = await window.webContents.executeJavaScript(
        "window.studio.importFootage()",
      );
      assert.equal(assets.length, 3);
      assert.equal(assets.filter((a) => a.error).length, 1);
      assert.equal(assets.filter((a) => a.thumbnail).length, 2);
      const thumb = assets.find((a) => a.thumbnail).thumbnail;
      console.log("Smoke: checking media protocol");
      guidedAsset = assets.find(a => a.path === video);
      const call = (method, ...args) => window.webContents.executeJavaScript(
        "(async()=>{try{return {value:await window.studio." + method + "(..." + JSON.stringify(args) + ")}}catch(e){return {error:e.message}}})()"
      ).then(result=>{if(result.error) throw new Error(method+" "+result.error);return result.value;});
      const localScan=await call("scanFootagePaths",[fixtures,video,path.join(fixtures,"missing.mov")]);
      assert.equal(localScan.files.length,3);
      assert.ok(localScan.sources[2].warning);
      await assert.rejects(call("importScanned",localScan.id,[audio]),/ngoài danh sách/);
      const picked=await call("importScanned",localScan.id,[video,video]);
      assert.equal(picked.length,1);
      assert.equal(picked[0].path,video);
      await call("saveSettings", {openaiKey:"offline-test-only", elevenKey:"offline-test-only", model:"gpt-4.1-mini", voiceId:"offline-voice", voiceModel:"eleven_multilingual_v2"});
      const cloudLink="https://docs.google.com/document/d/ConfigExample01/edit";
      assert.equal((await call("syncSettings",cloudLink)).cloudSource,cloudLink);
      const driveLink="https://drive.google.com/file/d/ConfigExample02/view";
      assert.equal((await call("syncSettings",driveLink)).cloudSource,driveLink);
      await assert.rejects(call("syncSettings","https://docs.google.com/document/d/ExampleDoc13/edit"),/JSON/);
      assert.equal((await call("settings")).cloudSource,driveLink);
      assert.equal(await call("savedElevenLabsKey"),"offline-test-only");
      console.log("PASS: cloud sync Docs + Drive JSON, preserve keys, rollback invalid input");
      const guided = {...project, title:"", id:randomUUID(), sceneGuide:guide, assets:[guidedAsset], beats:[], musicEnabled:false};
      const analyzed = await call("analyze", guided);
      const classified = await call("analyzerSnapshot", guide);
      assert.ok(classified.shots.some(s => s.semantic?.tags.includes("Vận hành thiết bị")));
      const fromOtherGuide=await call("analyzerSnapshot","Khán giả");
      assert.equal(fromOtherGuide.shots.length,1);
      assert.deepEqual(fromOtherGuide.shots[0].semantic.tags,[]);
      const firstCalls = classifyCalls;
      assert.equal(firstCalls, 1);
      await call("analyze", guided);
      assert.equal(classifyCalls, firstCalls);
      const library = await call("sceneLibrary");
      assert.ok(library.some(r => r.code === "SC05"));
      await call("saveSceneLibrary", library);
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, "userdata","scene-library.json"), "utf8")).rows, library);
      const coded = {...guided, sceneGuide:undefined, scenePlan:[{name:"Hook",visuals:"Kiểm tra đường truyền ảnh",voice:"Xin chào HBG",seconds:5,codes:"SC04 / SC05"}]};
      await call("analyze", coded);
      assert.equal(classifyCalls,firstCalls);
      await call("analyzerRun",coded,{},classified.shots[0].id);
      assert.equal(classifyCalls,firstCalls+1);
      const tourCached=await call("analyzerRun",{...coded,category:"tour"},{});
      assert.equal(classifyCalls,firstCalls+1);
      assert.ok(tourCached.summary.includes("Không gọi OpenAI"));
      assert.equal(tourCached.shots.filter(s=>s.hash===classified.shots[0].hash).length,1);
      assert.ok(tourCached.shots.some(s=>s.semantic?.tags.includes("SC05")));
      console.log("PASS: one paid analysis across guides, only explicit reanalysis sends images");
      const ui = code => window.webContents.executeJavaScript(code, true);
      const clickText = (selector, label) => ui(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(el=>el.textContent.includes(${JSON.stringify(label)})).click()`);
      await clickText(".workflow button","Kịch bản");
      await waitFor("document.querySelector('.beat-editor')");
      const afterImportCount=classifyCalls;
      await clickText("button","Sửa kịch bản theo footage");
      await waitFor("document.querySelector('.brief-request')?.value.includes('theo footage')");
      await waitFor("document.querySelector('.brief-chat .analysis-guide')?.textContent.includes('0 đoạn đã phân tích')");
      assert.ok(await ui("document.querySelector('.brief-actions .primary').disabled"));
      const requestBeforeAnalysis=await ui("document.querySelector('.brief-request').value");
      assert.ok(await ui("document.querySelector('.analysis-guide .analyze-project')"));
      await clickText(".missing-footage-actions button","Mở bước Footage");
      await waitFor("document.querySelector('.footage-library-heading')");
      await clickText(".analysis-guide button","Quay lại yêu cầu");
      await waitFor("document.querySelector('.brief-request')");
      assert.equal(await ui("document.querySelector('.brief-request').value"),requestBeforeAnalysis);
      assert.equal(classifyCalls,afterImportCount);
      await waitFor("document.querySelector('.missing-footage-actions .analyze-project:enabled')");
      testingProjectImage=true;
      await clickText(".missing-footage-actions button","Phân tích footage");
      await waitFor("!document.querySelector('.brief-chat .analysis-guide') && !document.querySelector('.brief-actions .primary').disabled && !document.querySelector('.progress-card')");
      assert.equal(await ui("document.querySelector('.brief-request').value"),requestBeforeAnalysis);
      testingProjectImage=false;
      assert.ok(classifyCalls>afterImportCount);
      console.log("PASS: direct project analysis keeps draft and enables sending");
      console.log("PASS: imported vs analysed, free navigation and draft preserved");
      assert.equal(chatCalls,0);
      await ui(`{const input=document.querySelector('.brief-request');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));}`);
      await clickText(".workflow button","Xuất video");
      await waitFor("document.querySelector('.draft-options')");
      await ui("document.querySelector('.draft-options').open=true");
      assert.ok(await ui(`(() => {
        const [a,b]=Array.from(document.querySelectorAll('.draft-options button'),el=>el.getBoundingClientRect());
        return Math.max(b.left-a.right,b.top-a.bottom)>=10 && document.documentElement.scrollWidth<=innerWidth;
      })()`),"CapCut draft actions must have space between them");
      await clickText(".workflow button","Thiết lập");
      await waitFor("document.querySelector('.manual-plan')");
      await ui("document.querySelector('.manual-plan').open=true");
      assert.ok(await ui(`(() => {
        const button=document.querySelector('.manual-plan section > button');
        return button.getBoundingClientRect().top-button.previousElementSibling.getBoundingClientRect().bottom>=10;
      })()`),"Separate the add-segment button from its instructions");
      console.log("PASS: manual plan and CapCut button spacing");
      await clickText("nav button","Dự án của tôi");
      await waitFor("document.querySelector('.project-card')");
      assert.equal(await ui("document.querySelector('.page-heading h1').textContent"),"Dự án của tôi");
      assert.ok(await ui("Math.abs(document.querySelector('.project-card').offsetWidth-document.querySelector('.project-card').offsetHeight)<=1"));
      await clickText("nav button","Kho footage");
      await waitFor("document.querySelectorAll('.stock-grid article').length===3");
      await ui("window.savedConfirm=window.confirm; window.confirm=()=>false; document.querySelector('.stock-trash').click()");
      assert.equal((await call("footageStock")).length,3);
      await ui("window.confirm=()=>true; document.querySelector('.stock-trash').click()");
      await waitFor("document.querySelectorAll('.stock-grid article').length===2");
      assert.equal((await call("footageStock")).length,2);
      await ui("document.querySelector('.stock-undo button').click()");
      await waitFor("document.querySelectorAll('.stock-grid article').length===3");
      const shiftClick=(selector,index)=>ui("document.querySelectorAll("+JSON.stringify(selector)+")["+index+"].dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true,cancelable:true}))");
      await ui("document.querySelectorAll('.stock-pick input')[0].click()");
      await shiftClick(".stock-grid .gallery-open",2);
      await waitFor("document.querySelectorAll('.stock-pick input:checked').length===3");
      await clickText(".stock-tools button","Gắn nhãn");
      await waitFor("document.querySelector('.label-editor[open] input')");
      await ui(`{const el=document.querySelector('.label-editor input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Hội nghị Mùa Xuân, Hội nghị Mùa Hè, Hội nghị Mùa Thu');el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      await clickText(".label-editor button","Lưu nhãn");
      await waitFor("document.querySelectorAll('.stock-card-labels .toggle-labels[aria-expanded=false]').length===3");
      assert.equal(await ui("document.querySelector('.stock-card-labels').querySelectorAll('button[title]').length"),2);
      await ui("document.querySelector('.toggle-labels').click()");
      await waitFor("document.querySelectorAll('.toggle-labels[aria-expanded=true]').length===1");
      assert.ok(await ui("document.querySelector('.stock-card-labels').querySelectorAll('button[title]').length>2"));
      await ui("document.querySelector('.toggle-labels').click()");
      await waitFor("document.querySelectorAll('.toggle-labels[aria-expanded=true]').length===0");
      console.log("PASS: stock labels expand independently and collapse");
      assert.ok((await call("footageStock")).every(r=>r.labels.some(l=>l.value==="Hội nghị Mùa Xuân"&&!l.auto)));
      await ui(`{const el=document.querySelector('.stock-tools input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'hoi nghi mua xuan');el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      assert.equal(await ui("document.querySelectorAll('.stock-grid article').length"),3);
      await ui(`{const el=document.querySelector('.stock-tools input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      await ui("document.querySelector('.edit-labels').click()");
      await clickText(".label-editor .stock-labels button","Hội nghị Mùa Xuân");
      await clickText(".label-editor button","Lưu nhãn");
      await waitFor("!document.querySelector('.label-editor')");
      assert.ok(!(await call("footageStock")).every(r=>r.labels.some(l=>l.value==="Hội nghị Mùa Xuân")));
      console.log("PASS: bulk event labels, Vietnamese search and removal");
      await ui("document.querySelectorAll('.stock-grid .gallery-open')[2].click()");
      await shiftClick(".stock-pick input",0);
      await waitFor("document.querySelectorAll('.stock-pick input:checked').length===3");
      await clickText(".stock-tools button","Bỏ chọn");
      await shiftClick(".stock-pick input",2);
      assert.equal(await ui("document.querySelectorAll('.stock-pick input:checked').length"),1);
      await clickText(".stock-tools button","Bỏ chọn");
      console.log("PASS: Shift selection in both directions across cards and checkboxes, clear resets anchor");
      await ui("document.querySelectorAll('.stock-pick input')[0].click()");
      await ui("document.querySelectorAll('.stock-pick input')[2].click()");
      await waitFor("document.querySelector('.stock-tools .stock-remove').textContent.includes('(2)')");
      const kept=await ui("document.querySelectorAll('.stock-grid article')[1].querySelector('details p').textContent");
      await clickText(".stock-tools button","Xóa khỏi kho");
      await waitFor("document.querySelectorAll('.stock-grid article').length===1");
      assert.deepEqual((await call("footageStock")).map(r=>r.asset.path),[kept]);
      await ui("document.querySelector('.stock-undo button').click()");
      await waitFor("document.querySelectorAll('.stock-grid article').length===3");
      await clickText(".stock-tools button","Chọn tất cả");
      await clickText(".stock-tools button","Xóa khỏi kho");
      await waitFor("document.querySelectorAll('.stock-grid article').length===0");
      await ui("window.confirm=window.savedConfirm;document.querySelector('.stock-undo button').click()");
      await waitFor("document.querySelectorAll('.stock-grid article').length===3");
      assert.ok(fs.existsSync(image)&&fs.existsSync(video));
      console.log("PASS: stock removal, cancel, bulk delete and undo preserve originals");
      await ui("[...document.querySelectorAll('.stock-grid .gallery-open')].find(b=>!b.textContent.includes('Trong dự án')&&!b.textContent.includes('Lỗi đọc file')).click()");
      await clickText(".stock-tools button","Thêm vào dự án");
      await waitFor("document.querySelector('.upload-zone')");
      assert.equal(await ui("!!document.querySelector('.reuse-rules')"),false);
      const beforeSourceChange=classifyCalls;
      await clickText(".source-picker button","Footage dự án");
      await waitFor("document.querySelector('.source-dialog[open] .source-list input')");
      assert.equal(await ui("document.querySelector('.source-controls input[type=checkbox]').checked"),true);
      await ui("[...document.querySelectorAll('.source-list label')].find(l=>l.textContent.includes('Chưa dùng')).querySelector('input').click()");
      await clickText(".source-dialog button","Áp dụng");
      await waitFor("!document.querySelector('.source-dialog') && document.querySelector('.source-picker').innerText.includes('1/2')");
      const selectedProject=(await call("load")).find(p=>p.projectSourcesOnly && p.inactiveAssets?.length===1);
      assert.ok(selectedProject);
      assert.ok(!selectedProject.assets.some(a=>a.id===selectedProject.inactiveAssets[0].id));
      await clickText(".source-picker button","Footage dự án");
      await ui("document.querySelector('.source-controls input[type=checkbox]').click()");
      await clickText(".source-dialog button","Chọn tất cả");
      await clickText(".source-dialog button","Áp dụng");
      await waitFor("!document.querySelector('.source-dialog') && document.querySelector('.source-picker').innerText.includes('2/2')");
      assert.equal(classifyCalls,beforeSourceChange);
      console.log("PASS: choose project sources, persist, enable again without paid analysis");
      const originalLocal=process.env.LOCALAPPDATA;
      const originalPicker=dialog.showOpenDialog;
      const selectedRoot=path.join(work,"selected-root");
      fs.mkdirSync(selectedRoot);
      fs.writeFileSync(path.join(selectedRoot,"root_meta_info.json"),'{"all_draft_store":[]}');
      process.env.LOCALAPPDATA=path.join(work,"empty-local");
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[selectedRoot]});
      await clickText("button","Cài đặt ứng dụng");
      await waitFor("document.querySelector('.modal .settings-advanced')");
      assert.equal(await ui("document.querySelector('.modal .settings-advanced').open"),false);
      assert.equal(await ui("document.querySelector('.settings-profile input[type=password]')"),null);
      await ui("document.querySelector('.modal .settings-advanced summary').click()");
      await ui("document.querySelector('.modal .project-settings-section:not(.project-appearance):has(.capcut-destination) summary').click()");
      await waitFor("document.querySelector('.modal')?.textContent.includes('GitHub Releases')");
      assert.equal((await call("updateApp","status")).current,app.getVersion());
      assert.equal(updateChecks,1);
      await clickText(".modal .config-transfer button","Kiểm tra cập nhật");
      await waitFor("document.querySelector('.modal .config-transfer [role=alert]')?.textContent.includes('GitHub')");
      assert.equal(updateChecks,2);
      await waitFor("document.querySelectorAll('.capcut-destination button').length===2");
      assert.ok(await ui("document.querySelector('.capcut-destination').getBoundingClientRect().height>0"));
      await clickText(".capcut-destination button","Chọn thư mục");
      await waitFor("document.querySelector('.capcut-location')?.textContent.includes('selected-root')");
      assert.equal(await call("capCutRoot"),selectedRoot);
      const autoRoot=path.join(work,"auto-root");
      fs.mkdirSync(autoRoot);
      fs.writeFileSync(path.join(autoRoot,"root_meta_info.json"),'{"all_draft_store":[]}');
      const cfg=path.join(process.env.LOCALAPPDATA,"CapCut","User Data","Config");
      fs.mkdirSync(cfg,{recursive:true});
      fs.writeFileSync(path.join(cfg,"globalSetting"),"currentCustomDraftPath="+autoRoot.replaceAll("\\","/"));
      await clickText(".capcut-destination button","Tự tìm");
      await waitFor("document.querySelector('.capcut-location')?.textContent.includes('auto-root')");
      assert.equal(await call("capCutRoot"),autoRoot);
      dialog.showOpenDialog=originalPicker;
      if(originalLocal===undefined)delete process.env.LOCALAPPDATA;
      else process.env.LOCALAPPDATA=originalLocal;
      console.log("PASS: CapCut settings spacing, manual fallback and automatic rediscovery");
      await ui("document.querySelector('.reuse-rules summary').click()");
      await clickText(".modal button","Lưu cấu hình");
      await waitFor("!document.querySelector('.modal')");
      assert.equal((await call("settings")).reuse.reuseDays,30);
      const oldPicker=dialog.showOpenDialog;
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[audio]});
      const importedSound=await call("libraryAudio","music");
      dialog.showOpenDialog=oldPicker;
      assert.equal(importedSound.length,1);
      await clickText("nav button","Thư viện âm thanh");
      await waitFor("document.querySelectorAll('section audio').length===3");
      await ui("document.querySelector('section audio').load()");
      await ui("document.querySelector('section audio').play()");
      await waitFor("document.querySelector('section audio').currentTime>0.03");
      console.log("PASS: import and play library audio");
      await clickText("nav button","Thư viện mã cảnh");
      await waitFor("document.querySelector('.scene-code-card')");
      await clickText(".scene-filters button","Tour");
      await waitFor("document.querySelectorAll('.scene-code-card').length===20");
      assert.ok(await ui(`[".scene-code-card",".scene-group-picker",".scene-code-header input",".scene-filters button",".scene-query input",".scene-search-bar button"].every(selector=>getComputedStyle(document.querySelector(selector)).borderRadius==="8px")`), "Consistent corner radius in scene library");
      const searchCode=text=>ui('(()=>{const el=document.querySelector(".scene-query input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,'+JSON.stringify(text)+');el.dispatchEvent(new Event("input",{bubbles:true}));})()');
      await searchCode("san bay");
      await waitFor("document.querySelector('.scene-code-card').ariaLabel==='TR04'");
      await clickText(".scene-search-bar button","Tìm bằng AI");
      await waitFor("document.querySelector('.scene-filters').textContent.includes('AI gợi ý 1')");
      await ui("document.querySelector('.scene-card-open').click()");
      await waitFor("document.querySelector('#scene-title')?.textContent.includes('TR04')");
      await ui("document.querySelector('.scene-modal-head button').click()");
      await searchCode("");
      await clickText(".scene-filters button","Tất cả");
      await waitFor("document.querySelectorAll('.scene-code-card').length===32");
      console.log("PASS: Tour filter, accent-free lookup, AI search and correct scene modal");
      for (const [width,columns] of [[360,1],[820,2],[1300,3]]) {
        const valid = await ui(`(() => {
          const flow = document.querySelector('.scene-flow');
          flow.style.width = '${width}px';
          try {
            const cards = [...flow.querySelectorAll('.scene-code-card')];
            const boxes = cards.map(c=>c.getBoundingClientRect());
            return new Set(boxes.map(b=>b.left)).size === ${columns} && cards.every((card,i)=>{
              const icon = card.querySelector('.scene-group-picker svg');
              const label = card.querySelector('.scene-group-label');
              const range = document.createRange();
              range.selectNodeContents(label);
              const lines = [...range.getClientRects()];
              const header=card.querySelector('.scene-code-header');
              const code=header.querySelector('input').getBoundingClientRect();
              const tag=label.getBoundingClientRect();
              if (tag.top<=code.bottom || Math.abs(tag.width-header.getBoundingClientRect().width)>1) return false;
              if (card.ariaLabel==="TR03" && lines.length!==1) return false;
              if (!lines.every(line=>line.right<=icon.getBoundingClientRect().left && line.bottom<=label.getBoundingClientRect().bottom))return false;
              const previous = boxes[i-1], box = boxes[i];
              return (!i || (i % ${columns} === 0
                ? box.top > previous.top && box.left === boxes[0].left
                : box.top === previous.top && box.left > previous.left))
                && getComputedStyle(icon).right === '12px'
                && !card.querySelector('.scene-link')
                && card.querySelector('.scene-code-header').scrollWidth <= card.clientWidth;
            });
          } finally { flow.style.removeProperty('width'); }
        })()`);
        assert.ok(valid, "Scene card order and dropdown spacing at width " + width);
      }
      await clickText(".scene-card-open","SC05");
      await waitFor("document.querySelector('.scene-dialog[open] .gallery-open img')?.naturalWidth>0");
      await ui("document.querySelector('.gallery-open').click()");
      await waitFor("document.querySelector('.library-footage video')?.readyState>=2");
      await ui("document.querySelector('.library-footage video').play()");
      await waitFor("document.querySelector('.library-footage video')?.currentTime>0.1");
      await clickText(".gallery-toolbar button","Bổ sung footage");
      await clickText(".gallery-open",path.basename(image));
      await clickText(".library-footage button","Gắn vào mã cảnh");
      await clickText(".gallery-toolbar button","Bổ sung footage");
      await clickText(".library-footage button","Duyệt file mới");
      await waitFor("document.querySelector('.gallery-action') && !document.querySelector('.library-footage input')");
      await clickText(".gallery-open",path.basename(video));
      await waitFor("document.querySelector('.library-footage .scene-player video')?.readyState>=2");
      await ui("document.querySelector('.library-footage .scene-player video').play()");
      await waitFor("document.querySelector('.library-footage .scene-player video')?.currentTime>0.1");
      await ui("document.querySelector('.scene-modal-head button').click()");
      await waitFor("!document.querySelector('.scene-dialog')");
      await clickText(".group-manager summary","Quản lý");
      await ui(`{const el=document.querySelector('.group-manager input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Nhóm test');el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      await clickText(".group-manager button","Thêm nhóm");
      await clickText("fieldset button","Lưu thư viện");
      await waitFor("!document.querySelector('fieldset > .missing-footage-actions button.primary')?.disabled && !document.querySelector('.scene-dialog[open]')");
      const savedCatalog = await call("sceneCatalog");
      assert.ok(savedCatalog.groups.includes("Nhóm test"));
      assert.deepEqual(savedCatalog.rows.find(r=>r.code==="SC05").footage.map(a=>a.path),[image,video]);
      console.log("PASS: square project card, group creation, library selection, native file import, saved catalog and real playback of both scene previews");
      const afterClassify = classifyCalls;
      await ui("document.querySelector('.sidebar-projects button').click()");
      await waitFor("document.querySelector('.brief-request')");
      assert.ok(await ui("Array.from(document.querySelectorAll('.editor-content > fieldset > .card')).every(card=>Math.abs(card.offsetWidth-document.querySelector('.workflow').offsetWidth)<=1)"),"Setup cards span the workflow width");
      const pasted=fixtures+"\\\n"+JSON.stringify(video).replaceAll("\\\\","\\");
      await ui(`{const el=document.querySelector('.brief-request');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(pasted)});el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      await clickText(".path-import button","Quét đường dẫn");
      await waitFor("document.querySelectorAll('.path-import .path-sources > div').length===2");
      await clickText(".path-import button","Bỏ đường dẫn");
      await waitFor("document.querySelector('.brief-request').value===''");
      await clickText(".brief-tools button","Word / Excel");
      await waitFor("document.querySelector('.brief-excerpt option:nth-child(2)')");
      await ui("{const s=document.querySelector('.brief-excerpt select');s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}));}");
      await clickText(".brief-excerpt button","Gắn vào dự án");
      await waitFor("document.querySelector('.project-doc')");
      assert.equal(await ui("document.querySelector('.project-doc p').textContent"),"Làm video Gala");
      assert.ok(await ui("!document.querySelector('.plan-memory,.memory-columns,.memory-preview')"));
      const rulesFile=path.join(app.getPath("userData"),"planning-skills","global","SKILL.md");
      await call("discussPlan",coded,"Từ giờ luôn dùng giọng tự nhiên");
      assert.ok(fs.readFileSync(rulesFile,"utf8").includes("Giọng kể tự nhiên."));
      assert.equal(await ui("document.querySelector('.brief-request').value"),"");
      assert.equal((await call("readBrief","https://docs.google.com/document/d/ExampleDoc13/edit")).pages[0].text,"Nội dung Docs");
      assert.equal((await call("readBrief","https://docs.google.com/spreadsheets/d/ExampleSheet13/edit#gid=123")).pages[0].text,"TR01\tĐà Lạt cuối năm – đồi thông");
      assert.equal((await call("readBrief","https://drive.google.com/file/d/ExampleFile13/view")).pages[1].name,"Kịch bản");
      assert.equal(chatCalls,0);
      console.log("PASS: local Excel picker and Google Docs, Sheets, Drive mock downloads without AI");
      for(const [i,request] of ["Gala cuối năm","Sửa tên thành Hậu trường"].entries()){
        await ui(`{const el=document.querySelector('.brief-request');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(request)});el.dispatchEvent(new Event('input',{bubbles:true}));}`);
        await clickText(".brief-chat button","Gửi yêu cầu");
        await waitFor("document.querySelectorAll('.brief-log p').length==="+(2*i+2));
        await waitFor("document.querySelector('.brief-proposal')?.textContent.includes('"+(i?"Hậu trường":"Gala")+"') && !document.querySelector('.brief-request').disabled");
        assert.ok(await ui("!document.querySelector('.brief-proposal button')"));
        const assembled=(await call("load")).find(p=>p.planChat?.turns.length===i+1);
        assert.equal(assembled.beats[0].planSegment,i?"Hậu trường":"Gala");
        assert.equal(assembled.planChat.proposal,undefined);
      }

      assert.equal(chatCalls,2);
      await ui(`{const el=document.querySelector('.brief-request');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,"Bạn thấy mở đầu thế nào?");el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      await clickText(".brief-chat button","Gửi yêu cầu");
      await waitFor("document.querySelector('.brief-log').textContent.includes('Mình thích mở bằng cảnh lên đèn.')");
      assert.ok(await ui("document.querySelector('.brief-proposal').textContent.includes('Hậu trường')"));
      assert.equal(captionCalls,0);
      console.log("PASS: automatic scene assembly and revisions, chat-only follow-up keeps the timeline");
      const fromStock=(await call("load")).find(p=>p.planChat?.turns.length===3);
      const savedRules=fs.readFileSync(path.join(app.getPath("userData"),"planning-skills","projects",fromStock.id,"SKILL.md"),"utf8");
      assert.ok(savedRules.includes("Gala cuối năm"));
      assert.ok(!savedRules.includes("Không gửi nội dung này"));
      assert.ok(!fs.readFileSync(rulesFile,"utf8").includes("Gala cuối năm"));
      assert.equal(fromStock.beats[0].planSegment,"Hậu trường");
      assert.equal(fromStock.briefDocuments[0].text,"Làm video Gala");
      await ui("document.querySelector('.sidebar-projects button').click()");
      await waitFor("document.querySelector('.brief-request') && !document.querySelector('.project-doc')");
      assert.equal(await ui("document.querySelectorAll('.brief-log p').length"),0);
      await ui(`{const el=document.querySelector('.brief-request');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,"Từ giờ luôn dùng giọng trang trọng");el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      await waitFor("!document.querySelector('.brief-actions button.primary').disabled");
      await clickText(".brief-chat button","Gửi yêu cầu");
      await waitFor("document.querySelector('.brief-request').value===''");
      assert.ok(fs.readFileSync(rulesFile,"utf8").includes("Giọng kể trang trọng."));
      assert.equal(chatCalls,3);
      await ui(`{const el=document.querySelector('.brief-request');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,"Dựng giống video Gala lần trước");el.dispatchEvent(new Event('input',{bubbles:true}));}`);
      assert.ok(await ui("!document.querySelector('.memory-preview,.reference-picker')"));
      assert.equal(chatCalls,3);
      console.log("PASS: automatic global style and local prior-project selection without another AI call");
      assert.equal(fromStock.assets.length,1);
      assert.equal(fromStock.assets[0].path,video);
      assert.equal(fromStock.beats[0].assetId,fromStock.assets[0].id);
      assert.equal(classifyCalls,afterClassify);
      console.log("PASS: chat, revisions, stock-only automatic selection without additional analysis");
      const built = (await call("fillMissingScenes", await call("applyPlan", coded))).project;
      assert.equal(built.beats[0].assetId, guidedAsset.id);
      assert.deepEqual(built.beats[0].sceneCodes, ["SC04","SC05"]);
      const other = {...coded, id:randomUUID(), scenePlan:[{...coded.scenePlan[0],codes:"SC01"}]};
      await call("analyze",other);
      assert.equal(classifyCalls, afterClassify);
      assert.equal((await call("fillMissingScenes", await call("applyPlan",other))).remaining,1);
      const phPlan=await call("applyPlan",{...other,id:randomUUID(),useFootagePlaceholders:true});
      const imageFor=p=>p.assets.find(a=>a.placeholder&&a.id===p.beats[0].assetId);
      assert.ok(phPlan.beats[0].placeholderFor && fs.existsSync(imageFor(phPlan).path));
      const promptForCuts="Sửa kịch bản để tận dụng footage đã nhập";
      const beforeRevision=classifyCalls;
      const scoped=await call("discussPlan",phPlan,promptForCuts);
      assert.equal(scoped.proposal.picks[0].assetId,guidedAsset.id);
      assert.equal(scoped.proposal.rows[0].seconds,6);
      assert.equal(scoped.proposal.duration,6);
      assert.match(scoped.turns.at(-1).reply,/tự điều chỉnh/);
      assert.equal(phPlan.beats[0].sceneCodes[0],"SC01");
      const approved={...phPlan,id:randomUUID(),duration:scoped.proposal.duration,beats:[],scenePlan:scoped.proposal.rows,planChat:scoped};
      await assert.rejects(call("applyPlan",{...approved,assets:[]}),/thiếu footage/);
      const revision=await call("applyPlan",approved);
      assert.equal(revision.beats[0].assetId,guidedAsset.id);
      assert.ok(!revision.beats[0].placeholderFor && !revision.planChat.proposal);
      assert.equal(classifyCalls,beforeRevision);
      const noFiles=await call("discussPlan",{...phPlan,assets:[]},promptForCuts);
      assert.match(noFiles.turns.at(-1).reply,/Chưa gọi AI/);
      console.log("PASS: footage-aware rewrite, no video calls, exact picks on approval, stale picks refused");
      const same=(await call("fillMissingScenes",phPlan)).project;
      assert.equal(imageFor(same).id,imageFor(phPlan).id);
      const restored=(await call("fillMissingScenes",{...same,assets:same.assets.filter(a=>!a.placeholder)})).project;
      assert.ok(restored.beats[0].placeholderFor && fs.existsSync(imageFor(restored).path));
      const wider=await call("preparePlaceholders",{...restored,ratio:"16:9"});
      assert.equal(imageFor(wider).width,1280);
      assert.equal(wider.assets.filter(a=>a.placeholder).length,1);
      assert.equal(captionCalls,0);
      console.log("PASS: global placeholders on plan, cache refill, missing asset and ratio change");
      const partial=await call("translateCaptions",{...built,
        beats:[{...built.beats[0],id:"first",voice:"Giữ nguyên",caption:"Manual"},built.beats[0]],
        captionCues:[{startMs:0,endMs:1000,text:"Manual"},{startMs:1000,endMs:5000,text:""}]},[1]);
      assert.deepEqual(partial.beats.map(b=>b.caption),["Manual","Hello HBG"]);
      assert.deepEqual(partial.captionCues.map(c=>[c.text,c.startMs]),[["Manual",0],["Hello HBG",1000]]);
      const planned=await call("translateCaptions",built,[0]);
      assert.equal(planned.beats[0].caption,"Hello HBG");
      console.log("PASS: translating one scene preserves manual captions and cue times");
      const withVoice = await call("voice", planned);
      const original=planned.beats[0];
      const sharedLine={...planned,id:randomUUID(),avoidRepeatedShots:false,beats:[
        {...original,durationMs:2200,sectionStart:true,voice:"Xin chào",caption:"Hello"},
        {...original,id:randomUUID(),sourceInMs:original.sourceInMs+2200,durationMs:2800,sectionStart:false,voice:"HBG",caption:"HBG"}
      ]};
      const charged=voiceRequests;
      const grouped=await call("voice",sharedLine);
      assert.equal(voiceRequests,charged);
      assert.equal(grouped.beats.length,2);
      assert.equal(grouped.captionCues.length,2);
      assert.equal(grouped.voicePath,withVoice.voicePath);
      console.log("PASS: a whole spoken line spans multiple shots and reuses the original recording");
      const draftDir = path.join(work, "draft");
      fs.mkdirSync(draftDir);
      fs.writeFileSync(path.join(draftDir,"draft_content.json"), JSON.stringify({id:"offline-draft"}));
      fs.writeFileSync(path.join(draftDir,"draft_meta_info.json"), "{}");
      const realLocal=process.env.LOCALAPPDATA;
      try {
        process.env.LOCALAPPDATA=path.join(work,"fake-local");
        const capData=path.join(process.env.LOCALAPPDATA,"CapCut","User Data");
        const moved=path.join(work,"custom-projects");
        fs.mkdirSync(path.join(capData,"Config"),{recursive:true});
        fs.mkdirSync(moved);
        fs.writeFileSync(path.join(capData,"Config","globalSetting"),"currentCustomDraftPath="+moved.replaceAll("\\","/"));
        fs.writeFileSync(path.join(moved,"root_meta_info.json"),'{"all_draft_store":[]}');
        const split=(proj)=>({...proj,avoidRepeatedShots:false,transition:"zoom",soundEnabled:true,
          beats:[{...proj.beats[0],durationMs:2100},{...proj.beats[0],id:"bridge-2",durationMs:proj.beats[0].durationMs-2100,sourceInMs:proj.beats[0].sourceInMs+2100,voice:"",caption:""}],
          captionCues:[{startMs:0,endMs:2000,text:proj.beats[0].caption},{startMs:2100,endMs:3000,text:""}],voiceSignature:JSON.stringify([proj.beats[0].voice,""])});
        const scored=split(withVoice);
        const sound=await call("previewSound",scored);
        assert.ok(fs.statSync(sound).size>1000);
        const cover=await call("previewCover",scored);
        assert.ok(fs.statSync(cover).size>1000);
        const created=await call("exportCapCut",scored);
        assert.deepEqual(fs.readFileSync(path.join(created,"draft_cover.jpg")),fs.readFileSync(cover));
        assert.ok(fs.readFileSync(path.join(created,"draft_cover.txt"),"utf8").includes("Xin chào HBG"));
        assert.ok(fs.existsSync(JSON.parse(fs.readFileSync(path.join(created,"draft_meta_info.json"))).draft_cover));
        console.log("PASS: cover preview, CapCut cover and post");
        const scoredDraft=JSON.parse(fs.readFileSync(path.join(created,"draft_content.json"),"utf8"));
        assert.ok(scoredDraft.tracks.some(t=>t.name==="Nhạc nền"));
        const [transition]=scoredDraft.materials.transitions;
        assert.equal(transition.duration,600000);
        assert.ok(scoredDraft.tracks[0].segments[0].extra_material_refs.includes(transition.id));
        assert.ok(scoredDraft.tracks[0].segments[0].common_keyframes.some(k=>k.property_type==="KFTypeScaleX"));
        assert.ok(scoredDraft.materials.videos.every(m=>fs.existsSync(m.path)));
        console.log("PASS: CapCut source transition and zoom keys");
        assert.ok(scoredDraft.materials.audios.every(m=>fs.existsSync(m.path)));
        console.log("PASS: soundtrack preview and CapCut audio media");
        assert.equal(path.dirname(created),moved);
        assert.ok(fs.existsSync(path.join(created,"draft_content.json")));
        assert.equal(JSON.parse(fs.readFileSync(path.join(moved,"root_meta_info.json"),"utf8")).all_draft_store.length,1);
        console.log("PASS: auto-detected custom CapCut library and created draft");
      } finally {
        if(realLocal===undefined)delete process.env.LOCALAPPDATA;
        else process.env.LOCALAPPDATA=realLocal;
      }
      await call("exportCapCut", withVoice, draftDir);
      const stock = await call("footageStock");
      assert.equal(stock.length,3);
      assert.ok(stock.find(x=>x.asset.path===video).uses.some(u=>u.format==="CapCut" && u.projectId===withVoice.id));
      const nextVideo = {...coded,id:randomUUID()};
      const missingPlan = await call("applyPlan",nextVideo);
      const blocked = await call("fillMissingScenes",missingPlan);
      assert.equal(blocked.filled,0);
      assert.ok(blocked.excluded>0);
      assert.equal((await call("fillMissingScenes",{...missingPlan,genre:"Khác"})).filled,1);
      assert.equal((await call("fillMissingScenes",{...missingPlan,reuseDays:0,reuseVideos:0})).filled,0);
      const {model,geminiModel,voiceId,voiceModel,reuse}=await call("settings");
      const previousSettings={model,geminiModel,voiceId,voiceModel,reuse,openaiKey:"",elevenKey:"",geminiKey:""};
      await call("saveSettings",{...previousSettings,reuse:{...reuse,reuseDays:0,reuseVideos:0}});
      assert.equal((await call("fillMissingScenes",missingPlan)).filled,1);
      await call("saveSettings",previousSettings);
      await assert.rejects(call("exportCapCut",{...withVoice,id:nextVideo.id},draftDir),/trùng footage/);
      assert.equal(classifyCalls,afterClassify);
      console.log("PASS: stock import, reuse filter, genre isolation and export guard");
      const draft = JSON.parse(fs.readFileSync(path.join(draftDir,"draft_content.json")));
      assert.ok(draft.tracks.some(t => t.name === "ElevenLabs voice" && t.segments.length));
      assert.ok(draft.tracks.some(t => t.name === "Footage" && t.segments.length));
      console.log("PASS: guided shot classification, cache isolation, script, voice and editable CapCut tracks (mock providers)");
      const thumbStatus = await window.webContents.executeJavaScript(
        `new Promise(resolve => { const img = new Image(); img.onload = () => resolve(true); img.onerror = () => resolve(false); img.src = 'hbg-media://local/' + encodeURIComponent(${JSON.stringify(thumb)}); })`,
      );
      assert.equal(thumbStatus, true);
      const forbidden = await window.webContents.executeJavaScript(
        `new Promise(resolve => { const img = new Image(); img.onload = () => resolve(true); img.onerror = () => resolve(false); img.src = 'hbg-media://local/' + encodeURIComponent('C:\\Windows\\win.ini'); })`,
      );
      assert.equal(forbidden, false);
      await window.webContents.executeJavaScript(
        `window.studio.save(${JSON.stringify(project)})`,
      );
      await window.webContents.executeJavaScript(
        `window.studio.exportPlan(${JSON.stringify(project)})`,
      );
      assert.ok(fs.existsSync(path.join(work, "timeline.srt")));
      console.log("Smoke: rendering MP4 with captions");
      const result = await window.webContents.executeJavaScript(
        `window.studio.render(${JSON.stringify(project)})`,
      );
      assert.ok(fs.statSync(result.output).size > 1000);
      const base=result.output.slice(0,-4);
      assert.ok(fs.statSync(base+".jpg").size>1000);
      assert.ok(fs.readFileSync(base+".txt","utf8").includes("Hello")||fs.readFileSync(base+".txt","utf8").includes("Xin chào"));
      console.log("PASS: MP4 cover and post");
      const probe = spawnSync(
        require.resolve("@ffprobe-installer/win32-x64/ffprobe.exe"),
        [
          "-v",
          "error",
          "-show_format",
          "-show_streams",
          "-of",
          "json",
          result.output,
        ],
        { windowsHide: true },
      );
      const meta = JSON.parse(probe.stdout);
      assert.ok(Math.abs(Number(meta.format.duration) - 5) <= 0.15);
      assert.equal(
        meta.streams.find((s) => s.codec_type === "video").width,
        1080,
      );
      assert.ok(meta.streams.some((s) => s.codec_type === "audio"));
      const saveDialog = dialog.showSaveDialog;
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: path.join(work, "missing-folder", "output.mp4"),
      });
      const preserved = await window.webContents.executeJavaScript(
        `window.studio.saveVideoCopy(${JSON.stringify(result)})`,
      );
      assert.ok(preserved.outputNotice);
      assert.ok(fs.statSync(preserved.output).size > 1000);
      const occupiedCopy = path.join(work, "copy.mp4");
      fs.writeFileSync(occupiedCopy, "existing video");
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: occupiedCopy,
      });
      const copied = await window.webContents.executeJavaScript(
        `window.studio.saveVideoCopy(${JSON.stringify(preserved)})`,
      );
      assert.notEqual(copied.output, result.output);
      assert.equal(
        fs.statSync(copied.output).size,
        fs.statSync(result.output).size,
      );
      assert.equal(
        voiceRequests,
        1,
        "Saving another copy must not regenerate voice",
      );
      assert.equal(fs.readFileSync(occupiedCopy, "utf8"), "existing video");
      dialog.showSaveDialog = saveDialog;
      console.log(
        "PASS: blocked destination keeps completed video, save-copy retries without re-render or provider calls",
      );
      const mixed = spawnSync(
        ffmpeg,
        [
          "-v",
          "error",
          "-ss",
          "2",
          "-i",
          result.output,
          "-t",
          "0.4",
          "-vn",
          "-ar",
          "8000",
          "-ac",
          "1",
          "-f",
          "s16le",
          "pipe:1",
        ],
        { windowsHide: true },
      );
      assert.equal(mixed.status, 0, mixed.stderr.toString());
      const samples = Array.from({ length: mixed.stdout.length / 2 }, (_, i) =>
        mixed.stdout.readInt16LE(i * 2),
      );
      const amplitude = (hz) => {
        let re = 0,
          im = 0;
        samples.forEach((s, i) => {
          re += s * Math.cos((2 * Math.PI * hz * i) / 8000);
          im += s * Math.sin((2 * Math.PI * hz * i) / 8000);
        });
        return Math.hypot(re, im) / samples.length;
      };
      assert.ok(
        amplitude(220) < 8 && amplitude(440) > 100,
        "Only narration should be audible, including when opening a legacy project with music",
      );
      console.log(
        "PASS: Electron UI, preload, project storage, recursive import, Unicode paths, corrupt file handling, media allowlist, JSON/SRT, FFmpeg MP4 1080x1920 with audio and captions.",
      );
      for (const file of [outro, outroSilent]) {
        const withOutro = {
          ...project,
          duration: 6,
          avoidRepeatedShots:false,transition:file===outro?"fade":"dissolve",
          beats:[{...project.beats[0],durationMs:2100},{...project.beats[0],id:"b2",durationMs:2900,voice:"HBG",caption:"HBG"}],
          captionCues:[{startMs:0,endMs:2000,text:project.beats[0].caption},{startMs:2100,endMs:3900,text:"HBG"}],voiceSignature:JSON.stringify([project.beats[0].voice,"HBG"]),
          outro: file,
          musicPath: undefined,
        };
        // Both test files are explicitly restored as selected project files.
        {
          dialog.showOpenDialog = async (_parent, options) => ({
            canceled: false,
            filePaths: [file],
          });
          await window.webContents.executeJavaScript(
            `window.studio.selectFile('outro')`,
          );
        }
        const exported = await window.webContents.executeJavaScript(
          `window.studio.render(${JSON.stringify(withOutro)})`,
        );
        assert.equal(exported.outroDurationMs, 1000);
        const bodyAudio=spawnSync(ffmpeg,["-v","error","-ss","0.3","-i",exported.output,"-t","0.5","-ar","8000","-ac","1","-f","s16le","pipe:1"],{windowsHide:true});
        assert.equal(bodyAudio.status,0);
        const pcm=bodyAudio.stdout;
        function energyAt(hz){
          let x=0,y=0;
          for(let i=0;i<pcm.length/2;i++){
            const a=2*Math.PI*hz*i/8000;
            x+=pcm.readInt16LE(i*2)*Math.cos(a);
            y+=pcm.readInt16LE(i*2)*Math.sin(a);
          }
          return Math.hypot(x,y)*2/pcm.length;
        }
        assert.ok(energyAt(73.42)>30 && energyAt(440)>100,"Expected music bass and voice in MP4");
        console.log("PASS: MP4 contains music and narration");
        assert.equal(
          exported.beats.reduce((n, b) => n + b.durationMs, 0),
          5000,
        );
        const info = spawnSync(
          require.resolve("@ffprobe-installer/win32-x64/ffprobe.exe"),
          [
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            exported.output,
          ],
          { windowsHide: true },
        );
        const full = JSON.parse(info.stdout);
        assert.ok(Math.abs(Number(full.format.duration) - 6) <= 0.15);
        const end = spawnSync(
          ffmpeg,
          [
            "-v",
            "error",
            "-ss",
            "5.5",
            "-i",
            exported.output,
            "-vf",
            "crop=10:10:(iw-10)/2:(ih-10)/2,scale=1:1",
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
          ],
          { windowsHide: true },
        );
        assert.ok(
          end.stdout[0] > 180 && end.stdout[1] > 180 && end.stdout[2] < 100,
          "Last frame must contain yellow outro, not body or overlay",
        );
        const audioEnd = spawnSync(
          ffmpeg,
          [
            "-v",
            "error",
            "-ss",
            "5.4",
            "-i",
            exported.output,
            "-t",
            "0.3",
            "-vn",
            "-ar",
            "8000",
            "-ac",
            "1",
            "-f",
            "s16le",
            "pipe:1",
          ],
          { windowsHide: true },
        );
        assert.equal(audioEnd.status, 0, audioEnd.stderr.toString());
        const samples = Array.from(
          { length: audioEnd.stdout.length / 2 },
          (_, i) => audioEnd.stdout.readInt16LE(i * 2),
        );
        assert.ok(samples.length > 1000);
        const rms = Math.sqrt(
          samples.reduce((sum, n) => sum + n * n, 0) / samples.length,
        );
        if (file === outroSilent)
          assert.ok(rms < 40, "Silent outro must stay silent");
        else {
          const crossings = samples
            .slice(1)
            .filter((n, i) => n >= 0 && samples[i] < 0).length;
          const hz = crossings / (samples.length / 8000);
          assert.ok(
            rms > 500 && hz > 700 && hz < 1000,
            "Outro must retain its own 880Hz audio, not the body 440Hz",
          );
        }
      }
      console.log(
        "PASS: outro with mono audio and silent outro, different aspect ratio/FPS, final frame and total duration",
      );
      await window.webContents.executeJavaScript(
        `window.studio.saveSettings(${JSON.stringify({ openaiKey: "offline-test-only", elevenKey: "", voiceId: "offline-voice", voiceModel: "eleven_multilingual_v2", model: "offline-model" })})`,
      );
      const beforeSpacing=voiceRequests;
      const shortened=await call("voice",{...project,duration:10});
      assert.equal(shortened.voiceDurationMs,voiced.voiceDurationMs);
      assert.equal(shortened.duration,voiced.voiceDurationMs/1000);
      assert.equal(voiceRequests,beforeSpacing);
      await call("saveSettings",{openaiKey:"offline-test-only",elevenKey:"offline-test-only",voiceId:"offline-voice",voiceModel:"eleven_multilingual_v2",model:"offline-model"});
      const longText="Xin chào HBG. Đây là lời đọc được cân theo thời lượng.";
      const expanded=await call("voice",{...project,beats:[{...project.beats[0],voice:longText}],scenePlan:[{name:"A",voice:longText,seconds:5,codes:"SC05",visuals:"test"}],planChat:{turns:[{request:"test",reply:"test"}]}});
      assert.deepEqual(fs.readFileSync(expanded.voicePath),fs.readFileSync(longAudio));
      assert.equal(expanded.beats[0].voice,longText);
      assert.equal(expanded.scenePlan[0].seconds,expanded.voiceDurationMs/1000);
      assert.ok(Math.abs(expanded.voiceDurationMs-9000)<100);
      assert.equal(rewriteRequests,0);
      console.log("PASS: original audio unchanged, cuts shrink or grow without rewriting");
      const withoutMusic = await window.webContents.executeJavaScript(
        `window.studio.render(${JSON.stringify({ ...shortened, musicEnabled: false })})`,
      );
      assert.ok(fs.statSync(withoutMusic.output).size > 1000);
      console.log(
        "PASS: narration duration validation, original voice timing, voice-only mix, outro audio isolation",
      );
      await call("deleteProject", project.id);
      assert.ok((await call("footageStock")).find(r=>r.asset.path===image).uses.some(u=>u.projectId===project.id && u.format==="MP4"));
      assert.ok(!(await call("load")).some(p => p.id === project.id));
      await assert.rejects(call("save", project), /đã được xóa/);
      assert.ok((await call("load")).some(p => p.id === guided.id));
      assert.ok(fs.existsSync(video) && fs.existsSync(withoutMusic.output));
      console.log("PASS: project deletion persists, blocks stale saves and keeps source and output files");
      console.log("Smoke artifacts:", work);
      clearTimeout(timeout);
      app.exit(0);
    } catch (error) {
      console.error(error);
      clearTimeout(timeout);
      app.exit(1);
    }
  });
});




