import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createFeedbackService, validateReport } from "./server.mjs";

const id = "9c746865-a04f-4629-9598-13f907d3353b";
const report = { id, kind: "bug", title: "Lỗi xuất CapCut", description: "Bấm xuất khi chưa chọn thư mục.",
  step: "Xuất video", diagnostics: "Không tìm thấy thư mục", version: "0.1.14" };

test("forms accept bounded PNG and reject a mislabeled attachment", () => {
  const data = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQeUAAAAASUVORK5CYII=";
  assert.equal(validateReport({ ...report, image: { type: "image/png", data } }).image.data, data);
  assert.throws(() => validateReport({ ...report, image: { type: "image/jpeg", data } }), /400/);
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
