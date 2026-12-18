import {test} from "node:test";
import assert from "node:assert/strict";
import {promises as fs} from "node:fs";
import os from "node:os";
import path from "node:path";
import {sign,generateKeyPairSync,createHash} from "node:crypto";
import {newer,validateRelease,stage,lookup} from "../electron/updates";

test("signed updates reject altered manifests, wrong keys and altered installers",async t=>{
  assert.ok(newer("0.1.10","0.1.9"));
  assert.ok(!newer("0.1.9","0.1.10"));
  assert.ok(!newer("0.1.6","0.1.6"));
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"hbg-update-"));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const cache=path.join(dir,"cache");
  const {privateKey,publicKey}=generateKeyPairSync("ed25519");
  const key=publicKey.export({format:"pem",type:"spki"}).toString();
  const body=Buffer.from("demo");
  const data={size:body.length,sha256:createHash("sha256").update(body).digest("hex")};
  const payload=JSON.stringify({version:"0.1.10",Setup:data,Portable:data});
  const signature=sign(null,Buffer.from(payload),privateKey).toString("base64");
  const text=JSON.stringify({payload,signature});
  const info=validateRelease(text,key);
  assert.throws(()=>validateRelease(text.replace("0.1.10","2.1.10"),key));
  assert.throws(()=>validateRelease(text));
  await assert.rejects(lookup(dir));
  const calls:string[]=[];
  t.mock.method(globalThis,"fetch",async(url:string)=>{
    calls.push(url);
    return new Response(url.endsWith(".json")?text:body);
  });
  await assert.rejects(lookup(""),/chữ ký/);
  assert.deepEqual(await fs.readFile(await stage("",path.join(dir,"portable"),info,"Portable")),body);
  assert.deepEqual(calls,[
    "https://github.com/quihuan95/hbg-video-studio-2/releases/latest/download/hbg-update.json",
    "https://github.com/quihuan95/hbg-video-studio-2/releases/download/v0.1.10/HBG-Studio-Portable-0.1.10.exe"
  ]);
  await assert.rejects(stage(dir,cache,info,"Portable"));
  const file=path.join(dir,"HBG-Studio-Setup-0.1.10.exe");
  await fs.writeFile(file,"oops");
  await assert.rejects(stage(dir,cache,info,"Setup"),/sai mã/);
  assert.deepEqual(await fs.readdir(cache),[]);
  await fs.writeFile(file,body);
  assert.deepEqual(await fs.readFile(await stage(dir,cache,info,"Setup")),body);
});
