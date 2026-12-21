import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createFeedbackService, loadConfig, validateReport } from "./server.mjs";

const id = "9c746865-a04f-4629-9598-13f907d3353b";
const report = { id, kind: "bug", title: "Lỗi xuất CapCut", description: "Bấm xuất khi chưa chọn thư mục.",
  step: "Xuất video", diagnostics: "Không tìm thấy thư mục", version: "0.1.14" };

test("forms accept bounded PNG and reject a mislabeled attachment", () => {
  const data = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQeUAAAAASUVORK5CYII=";
  assert.equal(validateReport({ ...report, image: { type: "image/png", data } }).image.data, data);
  assert.throws(() => validateReport({ ...report, image: { type: "image/jpeg", data } }), /400/);
});

test("local Telegram test sends reports without GitHub credentials or an assignment button", async t => {
  const config = loadConfig({ HBG_FEEDBACK_TELEGRAM_ONLY: "1", HBG_FEEDBACK_CODE: "test-only-report-code-000000",
    HBG_TELEGRAM_BOT_TOKEN: "123:sample", HBG_TELEGRAM_CHAT_ID: "-42", HBG_TELEGRAM_ADMINS: "7" });
  const db = new DatabaseSync(":memory:");
  const notifications = [];
  const service = createFeedbackService(config, db, async (url, options) => {
    assert.match(url, /\/sendMessage$/);
    notifications.push(JSON.parse(options.body));
    return Response.json({ ok: true, result: { message_id: 7 } });
  });
  service.server.listen(0, "127.0.0.1");
  await once(service.server, "listening");
  t.after(() => { service.server.close(); db.close(); });
  const root = `http://127.0.0.1:${service.server.address().port}`;
  const headers = { Authorization: `Bearer ${config.reportCode}`, "Content-Type": "application/json" };
  assert.equal((await fetch(`${root}/reports`, { method: "POST", headers, body: JSON.stringify(report) })).status, 202);
  assert.equal((await fetch(`${root}/internal/reports/${id}/claim`, { method: "POST", headers, body: "{}" })).status, 404);
  await service.tick();
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].chat_id, "-42");
  assert.ok(notifications[0].text.includes(report.title));
  assert.equal(notifications[0].reply_markup, undefined);
});

test("Telegram mentions and photo captions create one receipt per request and ignore untagged chat", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sent = [];
  const botName = "hbg_feedback_bot";
  const tag = `@${botName}`;
  const base = { chat: { id: -42 }, from: { id: 7 } };
  const photo = (message_id, file_id, more = {}) => ({ ...base, message_id, media_group_id: "7000", photo: [{ file_id }], ...more });
  const tagged = { ...base, message_id: 13, text: `🎬 ${tag} Thay logo`,
    entities: [{ type: "mention", offset: 3, length: tag.length }],
    reply_to_message: { message_id: 12, text: "Logo khu vực góc trên." } };
  const caption = `${tag} Dùng hai ảnh này`;
  const albumTagged = photo(16, "photo-tagged", { caption,
    caption_entities: [{ type: "mention", offset: 0, length: tag.length }] });
  const first = [
    { ...base, message_id: 10, text: "Hỏi chuyện trong nhóm" },
    { ...tagged, chat: { id: -50 } },
    { ...tagged, from: { id: 99 } },
    tagged,
    tagged,
    photo(15, "photo-before"),
    albumTagged,
  ];
  const second = [photo(17, "photo-after"), albumTagged];
  let polls = 0;
  const config = { telegramOnly: true, reportCode: "unused", telegramToken: "test", chatId: "-42", admins: new Set(["7"]) };
  const service = createFeedbackService(config, db, async (url, options) => {
    const method = url.split("/").at(-1);
    if (method === "getMe") return Response.json({ ok: true, result: { username: botName } });
    if (method === "getUpdates") {
      const messages = polls++ ? second : first;
      return Response.json({ok: true, result: messages.map((message, index) => ({update_id: polls * 20 + index, message}))});
    }
    assert.equal(method, "sendMessage");
    sent.push(JSON.parse(options.body));
    return Response.json({ ok: true, result: { message_id: 40 + sent.length } });
  });
  await service.poll();
  await service.tick();
  await service.poll();
  await service.tick();
  assert.deepEqual(sent.map(message => message.reply_parameters.message_id).sort(), [13, 16]);
  assert.ok(sent.every(message => /^Đã tiếp nhận phiếu #[a-f0-9]{8}\.$/.test(message.text)));
  const detail = db.prepare("SELECT body FROM reports JOIN telegram_reports ON id=report_id WHERE source_message=13").get();
  const body = JSON.parse(detail.body);
  assert.equal(body.context, "Logo khu vực góc trên.");
  assert.match(body.description, /Thay logo/);
  assert.doesNotMatch(body.description, /@hbg_feedback_bot/);
  assert.deepEqual(db.prepare("SELECT file_id FROM telegram_images ORDER BY file_id").all().map(row => row.file_id),
    ["photo-after", "photo-before", "photo-tagged"]);
});

test("only the configured Telegram owner can approve a candidate and queue a real older version", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const messages = [];
  const reply = awaitable => Response.json({ok:true,result:awaitable});
  const assets = version => [...["Setup", "Portable"].map(kind => ({name:`HBG-Studio-${kind}-${version}.exe`,state:"uploaded"})),
    {name:"hbg-update.json",state:"uploaded"}];
  const config = { telegramOnly:true, localQueue:true, reportCode:"unused", telegramToken:"test", chatId:"-42", admins:new Set(["7"]) };
  const service = createFeedbackService(config, db, async (url, options) => {
    if (url.startsWith("https://api.github.com/")) return Response.json(["0.1.13", "0.1.14"].map(version =>
      ({tag_name:`v${version}`,draft:false,prerelease:false,assets:assets(version)})));
    if (url.endsWith("/sendMessage")) messages.push(JSON.parse(options.body));
    return reply({message_id:56});
  });
  const id = "123456789abc";
  db.prepare(`INSERT INTO release_reviews (id,version,base,commit_sha,folder,manifest_hash,title,state,changed)
    VALUES (?, '0.1.15', 'base', 'candidate-sha', 'folder', 'hash', 'Đổi logo', 'review', 1)`).run(id);
  await service.tick();
  assert.equal(messages[0].reply_markup.inline_keyboard[0][0].callback_data, `release:approve:${id}`);
  const click = (user, chat, data) => service.processUpdate({callback_query:{id:"callback",from:{id:user},message:{message_id:56,chat:{id:chat}},data}});
  await click(9, -42, `release:approve:${id}`);
  await click(7, -2, `release:approve:${id}`);
  assert.equal(db.prepare("SELECT state FROM release_reviews").get().state, "review");
  await click(7, -42, `release:approve:${id}`);
  await click(7, -42, `release:reject:${id}`);
  assert.equal(db.prepare("SELECT state FROM release_reviews").get().state, "approved");
  await click(7, -42, "release:versions");
  assert.deepEqual(messages[1].reply_markup.inline_keyboard.map(row => row[0].callback_data), ["release:back:v0.1.13"]);
  await click(7, -42, "release:back:v0.1.14");
  await click(7, -42, "release:back:v0.1.13");
  await click(7, -42, "release:back:v0.1.13");
  assert.deepEqual(db.prepare("SELECT tag FROM release_rollbacks").all().map(row => row.tag), ["v0.1.13"]);
});

test("report, authorized assignment, private runner claim, and draft PR notification", async t => {
  const attempts = [];
  const db = new DatabaseSync(":memory:");
  let isPrivate = true;
  const config = { repo: "example/private-automation", reportCode: "example-report-code", runnerCode: "example-runner-code",
    telegramToken: "test", chatId: "-42", admins: new Set(["7"]), githubToken: "unused" };
  const service = createFeedbackService(config, db, async (address, options) => {
    const method = address.split("/").at(-1);
    const body = options.body && JSON.parse(options.body);
    attempts.push({ method, body });
    if (method === "private-automation") return Response.json({ private: isPrivate, visibility: isPrivate ? "private" : "public", default_branch: "main" });
    if (method === "dispatches") return new Response(null, { status: 204 });
    return Response.json({ ok: true, result: { message_id: 42 } });
  });
  service.server.listen(0, "127.0.0.1");
  await once(service.server, "listening");
  t.after(() => { service.server.close(); db.close(); });
  const root = `http://127.0.0.1:${service.server.address().port}`;
  const post = (path, key, body) => fetch(root + path, { method: "POST", headers: {
    Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const runner = `/internal/reports/${id}`;
  assert.equal((await post("/reports", "bad-code", report)).status, 401);
  assert.equal((await post("/reports", config.reportCode, report)).status, 202);
  assert.equal((await post("/reports", config.reportCode, report)).status, 202);
  assert.equal((await post(`${runner}/claim`, config.reportCode, { run: "15.1" })).status, 401);
  assert.equal((await post(`${runner}/claim`, config.runnerCode, { run: "15.1" })).status, 409);
  await service.tick();
  assert.equal(attempts.filter(call => call.method === "sendMessage").length, 1);
  assert.equal(attempts.filter(call => call.method === "dispatches").length, 0);
  const callback = user => service.processUpdate({ callback_query: { id: "callback", from: { id: user },
    message: { chat: { id: -42 } }, data: `assign:${id}` } });
  await callback(9);
  await service.tick();
  assert.equal(attempts.filter(call => call.method === "dispatches").length, 0);
  await service.processUpdate({ message: { chat: { id: -42 }, from: { id: 7 },
    reply_to_message: { message_id: 42 }, text: "Xảy ra cả trên bản portable." } });
  await callback(7);
  isPrivate = false;
  await assert.rejects(service.tick(), /must be private/);
  isPrivate = true;
  await service.tick();
  await callback(7);
  await service.tick();
  assert.deepEqual(attempts.filter(call => call.method === "dispatches").map(call => call.body), [{ ref: "main", inputs: { report_id: id } }]);
  assert.equal((await (await post(`${runner}/claim`, config.runnerCode, { run: "15.1" })).json()).note, "Xảy ra cả trên bản portable.");
  assert.equal((await post(`${runner}/claim`, config.runnerCode, { run: "16.1" })).status, 409);
  assert.equal((await post(`${runner}/complete`, config.runnerCode, { run: "15.1", result: "pr", pr: "https://example.org" })).status, 400);
  const pr = "https://github.com/quihuan95/hbg-video-studio-2/pull/42";
  assert.equal((await post(`${runner}/complete`, config.runnerCode, { run: "15.1", result: "pr", pr })).status, 200);
  await service.tick();
  assert.ok(attempts.filter(call => call.method === "sendMessage").at(-1).body.text.includes(pr));
});
