import { test } from "node:test";
import assert from "node:assert/strict";
import { createProject, timeline, voiceSignature } from "../shared/types";
import {
  cutToRecording,
  alignBeats,
  alignSubtitlePhrases,
  selectVoiceAlignment,
  srtTime,
  validateTimeline,
  bodyDurationMs,
  fitVoiceTimeline,
} from "../shared/video";
test("English subtitles use each Vietnamese phrase's voice timing within a scene", () => {
  const p = fixture();
  p.beats[0].voice = "Giá 1,5 triệu, đúng không? Chốt nhé.";
  const characters = [...recordingText(p)];
  const starts = characters.map((_, i) => i * 0.1 + (i > 13 ? 0.4 : 0));
  const voiceProject = { ...p, voicePath: "voice.mp3", voiceSignature: voiceSignature(p), voiceDurationMs: 5000 };
  const phrases = alignSubtitlePhrases(voiceProject, { alignment: {
    characters, character_start_times_seconds: starts,
    character_end_times_seconds: starts.map(t=>t+0.075),
  } });
  assert.deepEqual(phrases[0].map(c=>c.text), ["Giá 1,5 triệu,", "đúng không?", "Chốt nhé."]);
  assert.equal(phrases[0][1].startMs, Math.round(starts[characters.indexOf("đ")]*1000));
  const translated = ["It costs 1.5 million,", "right?", "Let's go."];
  p.beats[0].caption = translated.join(" ");
  const exported = narrationCues({ ...voiceProject,
    captionCues: [{ startMs:0,endMs:3800,text:p.beats[0].caption },{startMs:4000,endMs:4500,text:"HBG"}],
    englishSubtitles: {voicePath:"voice.mp3",groups:[{index:0,voice:p.beats[0].voice,cues:phrases[0].map((cue,i)=>({...cue,text:translated[i]}))}]},
  });
  assert.deepEqual(exported.slice(0,3).map(c=>c.text), ["It costs 1.5 million,", "right?", "Let's go."]);
  assert.equal(exported[1].startMs, phrases[0][1].startMs);
});
test("English sheet sentences keep the Vietnamese pauses, decimal numbers and closing quotes",()=>{
  const p=fixture();
  p.beats[0].voice="Xin chào, các bạn. Sẵn sàng chưa? Đi thôi!";
  const characters=[...recordingText(p)];
  const starts=characters.map((_,i)=>i/10+(i>=characters.indexOf("S")?0.4:0));
  const [timing]=alignSubtitlePhrases(p,{alignment:{
    characters,character_start_times_seconds:starts,character_end_times_seconds:starts.map(t=>t+0.08)
  }},"sentence");
  assert.deepEqual(timing.map(c=>c.text),["Xin chào, các bạn.","Sẵn sàng chưa?","Đi thôi!"]);
  const lines=["Hello, Dr. Green.","“Ready for 1.5 miles?”","Let's go!"];
  const cues=splitSubtitleCue({text:lines.join(" "),startMs:0,endMs:6000},timing);
  assert.deepEqual(cues,timing.map((c,i)=>({...c,text:lines[i]})));
  assert.equal(cues[1].startMs,characters.indexOf("S")*100+400);
  assert.ok(cues[1].startMs>cues[0].endMs);
});

test("unmatched captions split within the original cue without overlapping or losing text",()=>{
  const short={startMs:0,endMs:2000,text:"A. B. Go.Now!"};
  assert.deepEqual(splitSubtitleCue(short).map(c=>c.text),["A.","B.","Go.","Now!"]);
  const cue={startMs:123,endMs:3456,text:"Wait…Really?!\nYes. One more\nDone!"};
  const cues=splitSubtitleCue(cue,[cue]);
  assert.deepEqual(cues.map(c=>c.text),["Wait…","Really?!","Yes.","One more","Done!"]);
  assert.equal(cues[0].startMs,cue.startMs);
  assert.equal(cues.at(-1)!.endMs,cue.endMs);
  assert.ok(cues.every((c,i)=>c.startMs<c.endMs && (!i || c.startMs===cues[i-1].endMs)));
  assert.deepEqual(cues.flatMap(c=>splitSubtitleCue(c)),cues);
});

const fixture = () => ({
  ...createProject(),
  duration: 6,
  assets: [
    {
      id: "a",
      name: "test.mp4",
      path: "D:/test.mp4",
      kind: "video" as const,
      durationMs: 8000,
      width: 1080,
      height: 1920,
    },
  ],
  beats: [
    {
      id: "b1",
      voice: "Xin chào",
      caption: "Hello",
      overlay: "",
      assetId: "a",
      sourceInMs: 0,
      durationMs: 3000,
    },
    {
      id: "b2",
      voice: "HBG",
      caption: "HBG",
      overlay: "",
      assetId: "a",
      sourceInMs: 4000,
      durationMs: 3000,
    },
  ],
});
test("ElevenLabs: dùng alignment gốc khi normalized alignment thay đổi văn bản", () => {
  const p = fixture();
  const chars = [...recordingText(p)];
  const original = {
    characters: chars,
    character_start_times_seconds: chars.map((_, i) => i * 0.2),
    character_end_times_seconds: chars.map((_, i) => i * 0.2 + 0.1),
  };
  const normalized = {
    characters: [..."Xin chào The HBG Official"],
    character_start_times_seconds: [],
    character_end_times_seconds: [],
  };
  assert.deepEqual(
    selectVoiceAlignment(p, {
      alignment: original,
      normalized_alignment: normalized,
    }),
    alignBeats(p, original),
  );
  assert.deepEqual(
    selectVoiceAlignment(p, { normalized_alignment: original }),
    alignBeats(p, original),
  );
});
test("timeline giữ timecode nguồn và tạo khoảng liên tiếp", () => {
  const p = fixture();
  validateTimeline(p);
  const t = timeline(p);
  assert.equal(t[1].timelineInMs, 3000);
  assert.equal(t[1].timelineOutMs, 6000);
  assert.equal(t[1].sourceOutMs, 7000);
});
test("từ chối đoạn vượt nguồn, thiếu asset và tổng duration sai", () => {
  const p = fixture();
  p.avoidRepeatedShots = false; // This test isolates source and total-duration validation.
  p.beats[1].sourceInMs = 6000;
  assert.throws(() => validateTimeline(p), /vượt thời lượng nguồn/);
  p.beats[1].sourceInMs = 0;
  p.beats[1].assetId = "missing";
  assert.throws(() => validateTimeline(p), /chưa chọn footage/);
  p.beats[1].assetId = "a";
  p.duration = 7;
  assert.throws(() => validateTimeline(p), /mục tiêu/);
});
test("alignment ánh xạ phụ đề dịch theo câu voice và hỗ trợ Unicode", () => {
  const p = fixture();
  p.beats[0].voice = "Chào 👋";
  const chars = [..."Chào 👋 Giờ Hắt Bê Gờ"];
  const cues = alignBeats(p, {
    characters: chars,
    character_start_times_seconds: chars.map((_, i) => i * 0.2),
    character_end_times_seconds: chars.map((_, i) => i * 0.2 + 0.1),
  });
  assert.deepEqual(cues, [
    { startMs: 0, endMs: 1100, text: "Hello" },
    { startMs: 1400, endMs: (chars.length-1)*200+100, text: "HBG" },
  ]);
});
test("written brand name stays in subtitle source while timing follows the spoken name",()=>{
  const p=fixture();
  p.beats[0].voice="The HBG, xin chào.";
  p.beats[1].voice="HBG tiếp tục.";
  const text=recordingText(p);
  assert.equal(text,"Giờ Hắt Bê Gờ, xin chào. Giờ Hắt Bê Gờ tiếp tục.");
  assert.notEqual(voiceSignature(p),JSON.stringify(p.beats.map(b=>b.voice)));
  const characters=[...text];
  const alignment={characters,character_start_times_seconds:characters.map((_,i)=>i/10),
    character_end_times_seconds:characters.map((_,i)=>(i+1)/10)};
  const cues=alignSubtitlePhrases(p,{alignment});
  assert.equal(cues[0][0].text,"The HBG,");
  assert.equal(cues[0][1].startMs,[...text.slice(0,text.indexOf("xin chào"))].length*100);
  assert.equal(cues[1][0].text,"HBG tiếp tục.");
});
test("từ chối alignment sai thay vì xuất timestamp giả", () => {
  assert.throws(
    () =>
      alignBeats(fixture(), {
        characters: ["x"],
        character_start_times_seconds: [0],
        character_end_times_seconds: [1],
      }),
    /khác văn bản/,
  );
});
test("bản voice cũ và cue sai không được render", () => {
  const p = {
    ...fixture(),
    voicePath: "voice.mp3",
    voiceDurationMs: 5900,
    voiceSignature: "",
    captionCues: [
      { startMs: 0, endMs: 2900, text: "Hello" },
      { startMs: 3000, endMs: 5900, text: "HBG" },
    ],
  };
  p.voiceSignature = voiceSignature(p);
  validateTimeline(p, true);
  p.beats[0].voice = "Đã sửa";
  assert.throws(() => validateTimeline(p, true), /bản lời thoại/);
  p.voiceSignature = voiceSignature(p);
  p.captionCues[0].endMs = 3100;
  assert.throws(() => validateTimeline(p, true), /chưa khớp timeline/);
});
test("SRT đổi mốc giờ và mili giây đúng định dạng", () => {
  assert.equal(srtTime(3661123), "01:01:01,123");
  assert.equal(srtTime(-10), "00:00:00,000");
});
test("outro nằm trong tổng thời lượng và dùng lại timing voice", () => {
  const p = {
    ...fixture(),
    duration: 7,
    outro: "outro.mp4",
    outroDurationMs: 1000,
    voicePath: "voice.mp3",
    voiceDurationMs: 5900,
    captionCues: [
      { startMs: 0, endMs: 2900, text: "Hello" },
      { startMs: 3000, endMs: 5900, text: "HBG" },
    ],
    voiceSignature: "",
  };
  p.voiceSignature = voiceSignature(p);
  assert.equal(bodyDurationMs(p), 6000);
  fitVoiceTimeline(p);
  validateTimeline(p, true);
  p.duration = 6;
  assert.throws(() => fitVoiceTimeline(p), /phần nội dung còn/);
  p.duration = 1;
  assert.throws(() => bodyDurationMs(p), /chiếm hết/);
});

test("recording determines cuts, preserves natural pauses and leaves outro separate",()=>{
  const p=fixture();
  p.outro="outro.mov";p.outroDurationMs=3033;
  p.voicePath="original.mp3";p.voiceDurationMs=3912;p.voiceSignature=voiceSignature(p);
  p.captionCues=[{startMs:0,endMs:1350,text:"Hello"},{startMs:1550,endMs:3992,text:"HBG"}];
  cutToRecording(p,[],()=>{});
  assert.deepEqual(p.beats.map(b=>b.durationMs),[1450,2462]);
  assert.equal(p.duration,6.945);
  assert.equal(p.captionCues[1].endMs,3912);
  assert.equal(p.voicePath,"original.mp3");
  assert.equal(p.voiceDurationMs,3912);
  validateTimeline(p,true);
});
test("recording longer than planned borrows free picture time without overlapping sources",()=>{
  const p=fixture();
  p.voicePath="original.mp3";p.voiceDurationMs=7400;p.voiceSignature=voiceSignature(p);
  p.captionCues=[{startMs:0,endMs:4500,text:"Hello"},{startMs:4550,endMs:7350,text:"HBG"}];
  cutToRecording(p,[],()=>{});
  assert.deepEqual(p.beats.map(b=>b.durationMs),[4000,3400]);
  assert.equal(p.captionCues[0].endMs,4500);
  validateTimeline(p,true);
});

import {removePicture,narrationGroups,editNarration,narrationCues,recordingText,splitSubtitleCue} from "../shared/narration";
test("a spoken line and its translation stay whole across montage cuts",()=>{
  const p:import("../shared/types").Project=fixture();
  p.beats.forEach(b=>b.planSegment="Hook");
  p.beats[0].voice="Company Trip nước ngoài: làm";
  p.beats[1].voice="thế nào để đi nhiều nơi?";
  p.beats[0].caption="For an overseas company trip, how";
  p.beats[1].caption="can you visit more places?";
  p.captionCues=[{startMs:20,endMs:2500,text:p.beats[0].caption},{startMs:2600,endMs:5700,text:p.beats[1].caption}];
  const [g]=narrationGroups(p.beats);
  assert.equal(g.voice,"Company Trip nước ngoài: làm thế nào để đi nhiều nơi?");
  assert.deepEqual(narrationCues(p),[{startMs:20,endMs:5700,text:"For an overseas company trip, how can you visit more places?"}]);
  for(const i of [0,1])assert.equal(removePicture(p.beats,i)[0].voice,g.voice);
  p.beats=editNarration(p.beats,g,"voice","Đi thôi!");
  assert.equal(recordingText(p),"Đi thôi!");
  const chars=[..."Đi thôi!"];
  const aligned=alignBeats(p,{characters:chars,character_start_times_seconds:chars.map((_,i)=>i*.2),character_end_times_seconds:chars.map((_,i)=>(i+1)*.2)});
  assert.equal(aligned.length,2);
  assert.equal(aligned[1].endMs,1600);
  p.beats[1].sectionStart=true;
  assert.equal(narrationGroups(p.beats).length,2);
});
