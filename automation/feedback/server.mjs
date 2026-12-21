import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const targetRepo = "quihuan95/hbg-video-studio-2";
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const imageLimit = 2 * 1024 * 1024;
const repoName = /^[\w.-]+\/[\w.-]+$/;
const terminal = new Set(["pr", "failed", "no-change"]);

function required(env, name, pattern) {
  const value = env[name]?.trim();
  if (!value || !pattern.test(value)) throw new Error(`Invalid or missing ${name}`);
  return value;
}

export function loadConfig(env) {
  const reportCode = required(env, "HBG_FEEDBACK_CODE", /^[\w-]{24,200}$/);
  const runnerCode = required(env, "HBG_FEEDBACK_RUNNER_CODE", /^[\w-]{32,200}$/);
  if (reportCode === runnerCode) throw new Error("Use separate codes for reports and runners");
  const repo = required(env, "HBG_AUTOMATION_REPO", repoName);
  if (repo.toLowerCase() === targetRepo) throw new Error("Use a separate private automation repository");
  return { reportCode, runnerCode, repo,
    telegramToken: required(env, "HBG_TELEGRAM_BOT_TOKEN", /^\d+:[\w-]+$/),
    chatId: required(env, "HBG_TELEGRAM_CHAT_ID", /^-?\d+$/),
    admins: new Set(required(env, "HBG_TELEGRAM_ADMINS", /^\d+(?:\s*,\s*\d+)*$/).split(/\s*,\s*/)),
    githubToken: required(env, "HBG_GITHUB_DISPATCH_TOKEN", /^github_pat_[\w]+$/),
  };
}

function text(value, min, max) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max)
    throw new HttpError(400);
  return value.trim();
}

export function validateReport(body) {
  if (!body || !["bug", "feature"].includes(body.kind) || typeof body.id !== "string" || !uuid.test(body.id))
    throw new HttpError(400);
  const report = { id: body.id.toLowerCase(), kind: body.kind, title: text(body.title, 4, 120),
    description: text(body.description, 10, 2000), step: text(body.step, 0, 100),
    diagnostics: text(body.diagnostics, 0, 1500), version: text(body.version, 1, 64) };
  if (body.image !== undefined) {
    const { type, data } = body.image ?? {};
    if (!['image/png', 'image/jpeg'].includes(type) || typeof data !== "string" ||
        data.length > 4 * Math.ceil(imageLimit / 3)) throw new HttpError(400);
    const bytes = Buffer.from(data, "base64");
    const png = bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    const jpeg = bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
    if (bytes.length > imageLimit || bytes.toString("base64") !== data ||
        (type === "image/png" ? !png : !jpeg)) throw new HttpError(400);
    report.image = { type, data };
  }
  return report;
}

class HttpError extends Error {
  constructor(status) { super(`HTTP ${status}`); this.status = status; }
}

function authorize(request, secret) {
  const received = Buffer.from(request.headers.authorization || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new HttpError(401);
}

async function jsonBody(request, limit) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || "")) throw new HttpError(415);
  if (Number(request.headers['content-length']) > limit) throw new HttpError(413);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new HttpError(400); }
}

const now = () => Math.floor(Date.now() / 1000);
const short = id => id.slice(0, 8);

export function createFeedbackService(config, db, fetcher = fetch) {
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, body TEXT NOT NULL, image TEXT,
      created INTEGER NOT NULL, changed INTEGER NOT NULL, state TEXT NOT NULL, notified TEXT,
      message INTEGER, note TEXT NOT NULL DEFAULT '', run TEXT, pr TEXT);
    CREATE TABLE IF NOT EXISTS telegram_cursor (id INTEGER PRIMARY KEY CHECK (id = 1), offset INTEGER NOT NULL);
    INSERT OR IGNORE INTO telegram_cursor VALUES (1, 0);`);
  const get = id => db.prepare("SELECT * FROM reports WHERE id=?").get(id);
  function respond(res, status, body) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  }

  const server = createServer(async (req, res) => {
    try {
      if (req.method !== "POST") throw new HttpError(404);
      if (req.url === "/reports") {
        authorize(req, config.reportCode);
        const { image, ...report } = validateReport(await jsonBody(req, 3 * 1024 * 1024));
        if (!get(report.id)) {
          const count = db.prepare("SELECT count(*) AS n FROM reports WHERE created > ?").get(now() - 300).n;
          if (count >= 20) throw new HttpError(429);
          db.prepare("INSERT INTO reports (id, body, image, created, changed, state) VALUES (?, ?, ?, ?, ?, 'new')")
            .run(report.id, JSON.stringify(report), image ? JSON.stringify(image) : null, now(), now());
        }
        respond(res, 202, { id: report.id });
        return;
      }
      const route = /^\/internal\/reports\/([\da-f-]+)\/(claim|complete)$/.exec(req.url || "");
      if (!route || !uuid.test(route[1])) throw new HttpError(404);
      authorize(req, config.runnerCode);
      const body = await jsonBody(req, 4096);
      const run = text(body?.run, 1, 32);
      if (!/^\d+\.\d+$/.test(run)) throw new HttpError(400);
      const report = get(route[1]);
      if (!report) throw new HttpError(404);
      if (route[2] === "claim") {
        if (report.state !== "dispatching" && !(report.state === "running" && report.run === run)) throw new HttpError(409);
        db.prepare("UPDATE reports SET state='running', run=?, changed=? WHERE id=?").run(run, now(), report.id);
        respond(res, 200, { ...JSON.parse(report.body), note: report.note });
        return;
      }
      const { result, pr } = body;
      if (!terminal.has(result) || (result === "pr" && (typeof pr !== "string" ||
          !/^https:\/\/github\.com\/quihuan95\/hbg-video-studio-2\/pull\/\d+$/.test(pr)))) throw new HttpError(400);
      if (report.run !== run || (report.state !== "running" && report.state !== result)) throw new HttpError(409);
      db.prepare("UPDATE reports SET state=?, pr=?, changed=? WHERE id=?").run(result, result === "pr" ? pr : null, now(), report.id);
      respond(res, 200, { ok: true });
    } catch (error) {
      if (!res.destroyed) respond(res, error instanceof HttpError ? error.status : 500, { ok: false });
      if (!(error instanceof HttpError)) console.error("Feedback request failed");
    }
  });
  server.requestTimeout = 20_000;
  server.headersTimeout = 10_000;

  async function telegram(method, body, form = false) {
    const response = await fetcher(`https://api.telegram.org/bot${config.telegramToken}/${method}`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(35_000),
      headers: form ? undefined : { "Content-Type": "application/json" }, body: form ? body : JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(`Telegram ${method}: HTTP ${response.status}`);
    return payload.result;
  }

  const keyboard = (id, label) => ({ inline_keyboard: [[{ text: label, callback_data: `assign:${id}` }]] });
  const send = (text, extra) => telegram("sendMessage", { chat_id: config.chatId, text, ...extra });
  function canManage(message, sender) {
    return String(message?.chat?.id) === config.chatId && config.admins.has(String(sender?.id));
  }

  async function processUpdate(update) {
    const callback = update.callback_query;
    if (callback) {
      const id = /^assign:([\da-f-]+)$/.exec(callback.data || "")?.[1];
      const report = id && canManage(callback.message, callback.from) ? get(id) : undefined;
      let answer = "Bạn không có quyền giao phiếu này.";
      if (report) {
        const result = db.prepare(`UPDATE reports SET state='queued', run=NULL, pr=NULL, notified=NULL, changed=?
          WHERE id=? AND state IN ('new', 'failed', 'no-change') AND message IS NOT NULL`).run(now(), report.id);
        answer = result.changes ? "Đã giao Codex xử lý." : "Phiếu đã được giao hoặc đã có PR.";
      }
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: answer }).catch(() => {});
      return;
    }
    const message = update.message;
    if (message?.reply_to_message && typeof message.text === "string" && canManage(message, message.from)) {
      db.prepare(`UPDATE reports SET note=? WHERE message=? AND state IN ('new', 'failed', 'no-change')`)
        .run(message.text.trim().slice(0, 1500), message.reply_to_message.message_id);
    }
  }

  async function poll() {
    const { offset } = db.prepare("SELECT offset FROM telegram_cursor").get();
    const updates = await telegram("getUpdates", { offset, timeout: 20, allowed_updates: ["message", "callback_query"] });
    for (const update of updates) {
      await processUpdate(update);
      db.prepare("UPDATE telegram_cursor SET offset=?").run(update.update_id + 1);
    }
  }

  async function github(path, payload) {
    return fetcher(`https://api.github.com/repos/${config.repo}${path}`, { redirect: "error", signal: AbortSignal.timeout(15_000),
      method: payload ? "POST" : "GET", headers: { Authorization: `Bearer ${config.githubToken}`,
        Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "hbg-feedback" },
      body: payload && JSON.stringify(payload) });
  }

  async function checkAutomationRepo() {
    const response = await github("");
    if (!response.ok) throw new Error(`Automation repository: HTTP ${response.status}`);
    const metadata = await response.json();
    if (metadata.private !== true || metadata.visibility !== "private" || typeof metadata.default_branch !== "string")
      throw new Error("The automation repository must be private");
    return metadata.default_branch;
  }

  async function notify(report) {
    if (!report.message) {
      const { kind, title, description, version, step, diagnostics } = JSON.parse(report.body);
      const label = kind === "bug" ? "Báo lỗi" : "Đề xuất tính năng";
      const result = await send([`#${short(report.id)} · ${label}`, title, `${version} · ${step}`, description, diagnostics].filter(Boolean).join("\n\n"),
        { reply_markup: keyboard(report.id, "Giao Codex xử lý") });
      db.prepare("UPDATE reports SET message=?, notified='new' WHERE id=?").run(result.message_id, report.id);
    } else if (report.image) {
      const image = JSON.parse(report.image);
      const form = new FormData();
      form.set("chat_id", config.chatId);
      form.set("reply_parameters", JSON.stringify({ message_id: report.message, allow_sending_without_reply: true }));
      form.set("document", new Blob([Buffer.from(image.data, "base64")], {type: image.type}), image.type === "image/png" ? "report.png" : "report.jpg");
      await telegram("sendDocument", form, true);
      db.prepare("UPDATE reports SET image=NULL WHERE id=?").run(report.id);
    } else if (terminal.has(report.state) && report.state !== report.notified) {
      const statuses = { pr: `PR nháp đã sẵn sàng để bạn duyệt.\n${report.pr}`,
        failed: "Tác vụ chưa hoàn tất. Kiểm tra GitHub Actions trong repo tự động hóa riêng tư.",
        "no-change": "Codex chưa tạo được bản sửa. Xem kết quả trong GitHub Actions hoặc trả lời phiếu gốc để bổ sung." };
      await send(`#${short(report.id)} · ${statuses[report.state]}`, {
        reply_parameters: {message_id: report.message, allow_sending_without_reply: true},
        ...(report.state === "pr" ? {} : {reply_markup: keyboard(report.id, "Giao lại Codex")}),
      });
      db.prepare("UPDATE reports SET notified=? WHERE id=? AND state=?").run(report.state, report.id, report.state);
    }
  }

  async function tick() {
    db.prepare("UPDATE reports SET state='failed', changed=? WHERE state IN ('dispatching','running') AND changed < ?")
      .run(now(), now() - 3600);
    const next = db.prepare("SELECT * FROM reports WHERE state='queued' ORDER BY changed LIMIT 1").get();
    if (next) {
      const ref = await checkAutomationRepo();
      db.prepare("UPDATE reports SET state='dispatching', changed=? WHERE id=?").run(now(), next.id);
      try {
        const response = await github("/actions/workflows/hbg-feedback.yml/dispatches", { ref, inputs: { report_id: next.id } });
        if (!response.ok) {
          db.prepare("UPDATE reports SET state='failed', changed=? WHERE id=? AND state='dispatching'").run(now(), next.id);
          throw new Error(`GitHub dispatch: HTTP ${response.status}`);
        }
      } catch (error) {
        // A network timeout can occur after GitHub accepted the dispatch. Leave it claimable until expiry.
        console.error(error instanceof Error && /^GitHub dispatch: HTTP \d+$/.test(error.message) ? error.message : "GitHub dispatch response unavailable");
      }
    }
    const pending = db.prepare(`SELECT * FROM reports WHERE message IS NULL OR image IS NOT NULL OR
      (state IN ('pr','failed','no-change') AND COALESCE(notified,'')<>state) ORDER BY changed LIMIT 10`).all();
    for (const report of pending) await notify(report).catch(() => console.error(`Telegram notification pending for ${short(report.id)}`));
  }
  return { server, poll, tick, processUpdate, checkAutomationRepo };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const config = loadConfig(process.env);
  const dir = resolve(process.env.HBG_FEEDBACK_DATA || ".local/feedback");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const service = createFeedbackService(config, new DatabaseSync(resolve(dir, "feedback.sqlite")));
  await service.checkAutomationRepo();
  service.server.listen(Number(process.env.PORT || 8787), process.env.HOST || "127.0.0.1", () => console.log("HBG feedback listening"));
  async function loop(work, delay) {
    while (true) {
      try { await work(); } catch { console.error("Feedback background operation will retry"); }
      await new Promise(resolveDelay => setTimeout(resolveDelay, delay));
    }
  }
  void loop(service.poll, 1500);
  void loop(service.tick, 3000);
}
