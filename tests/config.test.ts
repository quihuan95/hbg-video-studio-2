import { test } from "node:test";
import assert from "node:assert/strict";
import { exportConfig, importConfig, mergeSettings } from "../electron/config";
import type { Settings } from "../shared/types";
const settings: Settings = { geminiKey: "test-gemini", openaiKey: "test-openai", elevenKey: "test-eleven", geminiModel: "gemini-test", model: "openai-test", voiceId: "voice-123", voiceModel: "voice-test" };

test("default config export omits all keys and import preserves local credentials", () => {
  const json = JSON.stringify(exportConfig(settings, false));
  assert.ok(!json.includes("Key"));
  assert.ok(!json.includes("test-openai"));
  const local = { ...settings, openaiKey: "local-openai", model: "old-model" };
  const restored = importConfig("\uFEFF" + json, local);
  assert.equal(restored.openaiKey, "local-openai");
  assert.equal(restored.model, settings.model);
  assert.equal(restored.voiceId, settings.voiceId);
  assert.equal(local.model, "old-model");
});
test("explicit key export roundtrips settings and blank fields keep current keys", () => {
  const local = { ...settings, geminiKey: "", elevenKey: "", openaiKey: "" };
  assert.deepEqual(importConfig(JSON.stringify(exportConfig(settings, true)), local), settings);
  assert.deepEqual(mergeSettings(settings, local), settings);
});
test("invalid or unsupported config is rejected without changing current settings or leaking input", () => {
  const original = structuredClone(settings);
  for (const raw of ["{broken", JSON.stringify({ ...exportConfig(settings, true), version: 2 }), JSON.stringify({ app: "other", version: 1, settings }), JSON.stringify({ app: "hbg-shorts-studio", version: 1, settings: { ...settings, model: 123 } })]) {
    assert.throws(() => importConfig(raw, settings), e => e instanceof Error && e.message.includes("không hợp lệ") && !e.message.includes(settings.openaiKey));
  }
  assert.deepEqual(settings, original);
});

test("reuse rules survive backup and importing older settings", () => {
  const reuse = { genre: "Gala", reuseDays: 0, reuseVideos: 3, reuseWholeFile: true };
  const local = { ...settings, reuse };
  assert.deepEqual(importConfig(JSON.stringify(exportConfig(local, false)), settings).reuse, reuse);
  assert.deepEqual(importConfig(JSON.stringify(exportConfig(settings, false)), local).reuse, reuse);
});

import {readCloudSettings} from "../electron/config";
test("cloud JSON only changes supplied public settings and accepts a public backup",()=>{
  const local={...settings,reuse:{genre:"Gala",reuseDays:17,reuseVideos:2,reuseWholeFile:true}};
  assert.deepEqual(readCloudSettings('{“model”:“new”,“reuse”:{“reuseDays”:5}}',local),{...local,model:"new",reuse:{...local.reuse,reuseDays:5}});
  assert.deepEqual(readCloudSettings(JSON.stringify(exportConfig(settings,false)),local),local);
  for(const raw of ["", "{}", "{", '{"reuse":{"reuseDays":-1}}','{"admin":1}',JSON.stringify(exportConfig(settings,true))])
    assert.throws(()=>readCloudSettings(raw,local),e=>e instanceof Error&&!e.message.includes(settings.openaiKey));
});


import {exportAppConfig,importAppConfig,preferences,exportDriveConfig,importDriveConfig} from "../electron/app-config";
import {createProject} from "../shared/types";
test("app backup restores settings and encrypted channel clients without project content",async()=>{
  const project={...createProject(),title:"private project",exportMode:"mp4" as const};
  const options={
    preferences:preferences.parse(project),cloudSource:"",rules:"Dùng giọng tự nhiên",
    folders:{capcut:"",video:"",updates:""},
    catalog:{rows:[],groups:[]}
  };
  const clients={tiktok:{clientKey:"client-id",clientSecret:"test-client-secret"}};
  const password="backup-password";
  const backup=await exportAppConfig(settings,options,clients,password);
  const text=JSON.stringify(backup);
  for(const secret of ["private project",settings.openaiKey,settings.elevenKey,settings.geminiKey,clients.tiktok.clientSecret,password])
    assert.ok(!text.includes(secret));
  const local={...settings,openaiKey:"local-key"};
  await assert.rejects(importAppConfig(text,local,"wrong-password"),/Sai mật khẩu/);
  const restored=await importAppConfig(text,local,password);
  assert.deepEqual(restored.clients,clients);
  assert.equal(restored.settings.openaiKey,settings.openaiKey);
  assert.equal(restored.options?.preferences.exportMode,"mp4");
  const publicFile=await exportAppConfig(settings,options,clients,"");
  const publicImport=await importAppConfig(JSON.stringify(publicFile),local,"");
  assert.equal(publicImport.settings.openaiKey,"local-key");
  assert.equal(publicImport.clients,undefined);
  assert.equal((await importAppConfig(JSON.stringify(exportConfig(settings,false)),local,"")).settings.openaiKey,"local-key");
});

test("Drive encrypts the entire backup including OAuth Desktop and verifies before import",async()=>{
  const google={client_id:"test.apps.googleusercontent.com",client_secret:"test-desktop-secret"};
  const clients={tiktok:{clientKey:"client-id",clientSecret:"test-client-secret"}};
  const options={preferences:preferences.parse(createProject()),cloudSource:"",rules:"private rules",
    folders:{capcut:"",video:"",updates:""},catalog:{rows:[],groups:[]}};
  const plain=await exportAppConfig(settings,options,clients,"");
  const password="1a".repeat(32);
  const text=await exportDriveConfig(plain,settings,clients,google,password);
  for(const value of [google.client_id,google.client_secret,settings.openaiKey,settings.geminiKey,settings.elevenKey,
    clients.tiktok.clientSecret,settings.model,options.rules,password])assert.ok(!text.includes(value));
  await assert.rejects(importDriveConfig(text,settings,"2b".repeat(32)),/Không mở được cấu hình/);
  const tampered=JSON.parse(text);
  tampered.encrypted.data=tampered.encrypted.data.replace(/^./,(c:string)=>c==="0"?"1":"0");
  await assert.rejects(importDriveConfig(JSON.stringify(tampered),settings,password),/Không mở được cấu hình/);
  const loaded=await importDriveConfig(text,settings,password);
  assert.deepEqual(loaded.google,google);
  assert.deepEqual(loaded.clients,clients);
  assert.equal(loaded.settings.openaiKey,settings.openaiKey);
  assert.equal(loaded.options.rules,options.rules);
  assert.equal((await importAppConfig(JSON.stringify(await exportAppConfig(settings,options,clients,password,google)),settings,password)).google?.client_secret,google.client_secret);
});
