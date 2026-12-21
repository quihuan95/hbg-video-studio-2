import test from "node:test";
import assert from "node:assert/strict";
import {parseFootageMessage,parseProjectSources} from "../shared/footage-paths";

test("automatic setup extracts source links and local files before sending a brief",()=>{
  const sheet="https://docs.google.com/spreadsheets/d/abcdefghijk/edit#gid=2";
  const footage="https://example.com/clip.mp4?download=1";
  const folder="Y:\\Video dự án";
  assert.deepEqual(parseProjectSources(`Dựng video sự kiện\n${sheet}\n"${folder}"\n${footage}`),
    {text:"Dựng video sự kiện",paths:[folder],links:[sheet,footage]});
});

test("Explorer paths are separated from the brief and Google links",()=>{
  const brief="Dựng tiệc 30 giây\nhttps://docs.google.com/document/d/test";
  const folder="X:\\Hội nghị\\Đà Nẵng", file="Y:\\Video 9_16\\01.MOV";
  const parsed=parseFootageMessage([brief,folder+"\\",folder.toLowerCase(),'"'+file+'"'].join("\r\n"));
  assert.equal(parsed.text,brief);
  assert.deepEqual(parsed.paths.map(p=>p.toLowerCase()),[folder.toLowerCase(),file.toLowerCase()]);
  assert.deepEqual(parseFootageMessage('Dùng clip “'+file+'”'),{paths:[file],text:"Dùng clip"});
});

import {promises as fs} from "node:fs";
import {scanPaths} from "../electron/footage-paths";

test("NAS drive matching keeps original, resolves every file separately and skips duplicates",async t=>{
  const seen:string[]=[];
  const files=new Set(["X:\\A.mov","Y:\\A.mov","Y:\\B.mov","Z:\\C.mov","Y:\\D.mov"]);
  t.mock.method(fs,"lstat",async (file:string)=>{
    seen.push(file);
    if(!files.has(file))throw new Error("missing");
    return {isSymbolicLink:()=>false,isDirectory:()=>false,isFile:()=>true};
  });
  const result=await scanPaths(["X:\\A.mov","X:\\B.mov","X:\\C.mov","Y:\\B.mov","D:\\D.mov","X:\\unknown.mov"],new AbortController().signal,()=>{});
  assert.deepEqual(result.files,["X:\\A.mov","Y:\\B.mov","Z:\\C.mov"]);
  assert.deepEqual(result.sources.map(r=>r.count),[1,1,1,0,0,0]);
  assert.ok(result.sources[5].warning);
  assert.deepEqual(seen,["X:\\A.mov","X:\\B.mov","Y:\\B.mov","X:\\C.mov","Y:\\C.mov","Z:\\C.mov","Y:\\B.mov","D:\\D.mov","X:\\unknown.mov","Y:\\unknown.mov","Z:\\unknown.mov"]);
});
