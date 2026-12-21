import { createServer } from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { parseTelegramIntake, telegramImage } from "./telegram-intake.mjs";
import { decideRelease, migrateReleases, publishedVersions, queueRollback, releaseId, releaseTag } from "./release-store.mjs";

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
  const common = {
    reportCode,
    telegramToken: required(env, "HBG_TELEGRAM_BOT_TOKEN", /^\d+:[\w-]+$/),
    chatId: required(env, "HBG_TELEGRAM_CHAT_ID", /^-?\d+$/),
    admins: new Set(required(env, "HBG_TELEGRAM_ADMINS", /^\d+(?:\s*,\s*\d+)*$/).split(/\s*,\s*/)),
  };
  if (env.HBG_FEEDBACK_TELEGRAM_ONLY === "1") {
    return { ...common, telegramOnly: true, localQueue: env.HBG_FEEDBACK_LOCAL_QUEUE === "1" };
  }
  const runnerCode = required(env, "HBG_FEEDBACK_RUNNER_CODE", /^[\w-]{32,200}$/);
  if (reportCode === runnerCode) throw new Error("Use separate codes for reports and runners");
  const repo = required(env, "HBG_AUTOMATION_REPO", repoName);
  if (repo.toLowerCase() === targetRepo) throw new Error("Use a separate private automation repository");
  return { ...common, runnerCode, repo,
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
    CREATE TABLE IF NOT EXISTS telegram_reports (report_id TEXT PRIMARY KEY, source_key TEXT UNIQUE NOT NULL,
      chat TEXT NOT NULL, author TEXT NOT NULL, source_message INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS telegram_images (report_id TEXT NOT NULL, file_id TEXT NOT NULL,
      mime_type TEXT NOT NULL, PRIMARY KEY (report_id, file_id));
    INSERT OR IGNORE INTO telegram_cursor VALUES (1, 0);`);
  migrateReleases(db);
  const get = id => db.prepare("SELECT * FROM reports WHERE id=?").get(id);
  const canAssign = !config.telegramOnly || config.localQueue;
  let botUsername;
  const pendingAlbums = new Map();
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
          const count = db.prepare(`SELECT count(*) AS n FROM reports WHERE created > ?
            AND NOT EXISTS (SELECT 1 FROM telegram_reports WHERE report_id=reports.id)`).get(now() - 300).n;
          if (count >= 20) throw new HttpError(429);
          db.prepare("INSERT INTO reports (id, body, image, created, changed, state) VALUES (?, ?, ?, ?, ?, 'new')")
            .run(report.id, JSON.stringify(report), image ? JSON.stringify(image) : null, now(), now());
        }
        respond(res, 202, { id: report.id });
        return;
      }
      const route = /^\/internal\/reports\/([\da-f-]+)\/(claim|complete)$/.exec(req.url || "");
      if (config.telegramOnly || !route || !uuid.test(route[1])) throw new HttpError(404);
      authorize(req, config.runnerCode);
      const body = await jsonBody(req, 4096);
      const run = text(body?.run, 1, 32);
      if (!/^\d+\.\d+$/.test(run)) throw new HttpError(400);
      const report = get(route[1]);
      if (!report) throw new HttpError(404);
      if (route[2] === "claim") {
        if (report.state !== "dispatching" && !(report.state === "running" && report.run === run)) throw new HttpError(409);
        db.prepare("UPDATE reports SET state='running', run=?, changed=? WHERE id=?").run(run, now(), report.id);
        const { n: telegramImageCount } = db.prepare("SELECT count(*) AS n FROM telegram_images WHERE report_id=?").get(report.id);
        respond(res, 200, { ...JSON.parse(report.body), note: report.note, telegramImageCount });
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
    return String(message?.chat?.id) === config.chatId && !sender?.is_bot && config.admins.has(String(sender?.id));
  }

  const versionMenu = { text: "Quay về bản cũ", callback_data: "release:versions" };
  async function sendVersions(sourceMessage) {
    const releases = await publishedVersions(fetcher);
    const options = releases.slice(1, 10);
    if (!options.length) {
      await send("Chưa có bản cũ đủ các tệp cập nhật để quay lại.", {reply_parameters: {message_id: sourceMessage}});
      return;
    }
    await send(`Bản đang phát hành ${releases[0].tag_name}. Chọn bản cũ để dựng lại. Bot sẽ gửi bản dựng cho bạn duyệt trước khi phát hành.`, {
      reply_parameters: {message_id: sourceMessage},
      reply_markup: {inline_keyboard: options.map(item => [{text: `Quay về ${item.tag_name}`, callback_data: `release:back:${item.tag_name}`}])},
    });
  }

  async function releaseCallback(callback) {
    const answer = text => telegram("answerCallbackQuery", {callback_query_id: callback.id, text}).catch(() => {});
    if (!config.localQueue || !canManage(callback.message, callback.from)) {
      await answer("Bạn không có quyền duyệt bản cập nhật.");
      return;
    }
    if (callback.data === "release:versions") {
      await answer("Đang lấy danh sách bản phát hành.");
      await sendVersions(callback.message.message_id).catch(() => send("Chưa đọc được danh sách bản phát hành. Hãy thử lại."));
      return;
    }
    const [, operation, target] = callback.data.split(":");
    if (operation === "back" && releaseTag.test(target)) {
      const versions = await publishedVersions(fetcher).catch(() => []);
      if (!versions.slice(1).some(item => item.tag_name === target)) {
        await answer("Bản cũ không còn trong danh sách. Hãy mở lại danh sách phiên bản.");
        return;
      }
      const result = queueRollback(db, target);
      await answer(result ? `Đã xếp dựng lại ${target}. Bạn sẽ duyệt trước khi phát hành.` : "Bản này đã có trong hàng chờ.");
      if (result) await send(`Đã xếp dựng lại ${target} · #${result.id}.`, {reply_parameters: {message_id: callback.message.message_id}});
      return;
    }
    if (releaseId.test(target) && ["approve", "reject"].includes(operation)) {
      const result = decideRelease(db, target, operation === "approve" ? "approved" : "rejected");
      await answer(result ? operation === "approve" ? `Đã duyệt và xếp phát hành v${result.version}.` : `Đã từ chối v${result.version}.`
        : "Bản này đã được xử lý hoặc hết hiệu lực.");
      return;
    }
    await answer("Thao tác không hợp lệ.");
  }

  function saveImages(id, images) {
    const insert = db.prepare("INSERT OR IGNORE INTO telegram_images VALUES (?, ?, ?)");
    for (const image of images) insert.run(id, image.fileId, image.type);
  }

  function acceptTelegramReport(message) {
    if (!botUsername || !canManage(message, message.from) || !Number.isSafeInteger(message.message_id)) return false;
    const author = String(message.from.id);
    const group = typeof message.media_group_id === "string" && /^\d{1,32}$/.test(message.media_group_id) ? message.media_group_id : undefined;
    const key = `${config.chatId}:${group ? `album:${group}` : `message:${message.message_id}`}`;
    const existing = db.prepare("SELECT * FROM telegram_reports WHERE source_key=?").get(key);
    const intake = parseTelegramIntake(message, botUsername);
    const image = telegramImage(message);
    if (existing) {
      if (existing.author === author && image) saveImages(existing.report_id, [image]);
      return true;
    }
    for (const [album, entry] of pendingAlbums) {
      if (entry.expires < now()) pendingAlbums.delete(album);
    }
    if (!intake) {
      if (group && image) {
        const albumKey = `${key}:${author}`;
        const pending = pendingAlbums.get(albumKey) ?? { expires: now() + 120, images: [] };
        if (pending.images.length < 10 && (pendingAlbums.has(albumKey) || pendingAlbums.size < 50)) {
          pending.images.push(image);
          pendingAlbums.set(albumKey, pending);
        }
      }
      return false;
    }

    const id = randomUUID();
    const { images, ...body } = intake;
    const albumKey = `${key}:${author}`;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT INTO reports (id, body, created, changed, state) VALUES (?, ?, ?, ?, 'new')")
        .run(id, JSON.stringify({ id, source: "telegram", ...body }), now(), now());
      db.prepare("INSERT INTO telegram_reports VALUES (?, ?, ?, ?, ?)").run(id, key, config.chatId, author, message.message_id);
      saveImages(id, [...(pendingAlbums.get(albumKey)?.images ?? []), ...images]);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    pendingAlbums.delete(albumKey);
    return true;
  }

  async function processUpdate(update) {
    const callback = update.callback_query;
    if (callback) {
      if (typeof callback.data === "string" && callback.data.startsWith("release:")) {
        await releaseCallback(callback);
        return;
      }
      if (!canAssign) return;
      const id = /^assign:([\da-f-]+)$/.exec(callback.data || "")?.[1];
      const report = id && canManage(callback.message, callback.from) ? get(id) : undefined;
      let answer = "Bạn không có quyền giao phiếu này.";
      if (report) {
        const result = db.prepare(`UPDATE reports SET state='queued', run=NULL, pr=NULL, notified=NULL, changed=?
          WHERE id=? AND state IN ('new', 'failed', 'no-change','release-rejected') AND message IS NOT NULL`).run(now(), report.id);
        answer = result.changes
          ? config.localQueue ? "Đã xếp phiếu vào hàng chờ Codex trên máy này." : "Đã giao Codex xử lý."
          : "Phiếu đã được giao hoặc đã có PR.";
      }
      await telegram("answerCallbackQuery", { callback_query_id: callback.id, text: answer }).catch(() => {});
      return;
    }
    const message = update.message;
    if (config.localQueue && message && canManage(message, message.from) && botUsername &&
        [`/phienban@${botUsername.toLowerCase()}`, "/phienban"].includes(message.text?.trim().toLowerCase())) {
      await sendVersions(message.message_id).catch(() => send("Chưa đọc được danh sách bản phát hành. Hãy thử lại."));
      return;
    }
    if (!message || acceptTelegramReport(message)) return;
    if (canAssign && message.reply_to_message && typeof message.text === "string" && canManage(message, message.from)) {
      db.prepare(`UPDATE reports SET note=? WHERE message=? AND state IN ('new', 'failed', 'no-change','release-rejected')`)
        .run(message.text.trim().slice(0, 1500), message.reply_to_message.message_id);
    }
  }

  async function poll() {
    if (!botUsername) {
      const bot = await telegram("getMe", {});
      if (!/^[\w]+$/.test(bot?.username ?? "")) throw new Error("Telegram bot username is unavailable");
      botUsername = bot.username;
    }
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
      const reply = db.prepare("SELECT chat, source_message FROM telegram_reports WHERE report_id=?").get(report.id);
      const actions = canAssign ? { reply_markup: keyboard(report.id, "Giao Codex xử lý") } : {};
      let result;
      if (reply) {
        result = await telegram("sendMessage", { chat_id: reply.chat, text: `Đã tiếp nhận phiếu #${short(report.id)}.`,
          reply_parameters: { message_id: reply.source_message }, ...actions });
      } else {
        const { kind, title, description, version, step, diagnostics } = JSON.parse(report.body);
        const label = kind === "bug" ? "Báo lỗi" : "Đề xuất tính năng";
        result = await send([`#${short(report.id)} · ${label}`, title, `${version} · ${step}`, description, diagnostics].filter(Boolean).join("\n\n"), actions);
      }
      db.prepare("UPDATE reports SET message=?, notified='new' WHERE id=?").run(result.message_id, report.id);
    } else if (report.image) {
      const image = JSON.parse(report.image);
      const form = new FormData();
      form.set("chat_id", config.chatId);
      form.set("reply_parameters", JSON.stringify({ message_id: report.message, allow_sending_without_reply: true }));
      form.set("document", new Blob([Buffer.from(image.data, "base64")], {type: image.type}), image.type === "image/png" ? "report.png" : "report.jpg");
      await telegram("sendDocument", form, true);
      db.prepare("UPDATE reports SET image=NULL WHERE id=?").run(report.id);
    } else if (canAssign && terminal.has(report.state) && report.state !== report.notified) {
      const statuses = { pr: `PR nháp đã sẵn sàng để bạn duyệt.\n${report.pr}`,
        failed: config.localQueue ? "Tác vụ cục bộ chưa hoàn tất. Có thể giao lại phiếu." : "Tác vụ chưa hoàn tất. Kiểm tra GitHub Actions trong repo tự động hóa riêng tư.",
        "no-change": "Chưa có bản sửa cho phiếu này. Bạn có thể trả lời phiếu gốc để bổ sung." };
      const source = db.prepare("SELECT source_message FROM telegram_reports WHERE report_id=?").get(report.id);
      await send(`#${short(report.id)} · ${statuses[report.state]}`, {
        reply_parameters: {message_id: source?.source_message ?? report.message, allow_sending_without_reply: true},
        ...(report.state === "pr" ? {} : {reply_markup: keyboard(report.id, "Giao lại Codex")}),
      });
      db.prepare("UPDATE reports SET notified=? WHERE id=? AND state=?").run(report.state, report.id, report.state);
    }
  }

  async function tick() {
    if (!config.telegramOnly) {
      db.prepare("UPDATE reports SET state='failed', changed=? WHERE state IN ('dispatching','running') AND changed < ?")
        .run(now(), now() - 3600);
    }
    const next = !config.telegramOnly && db.prepare("SELECT * FROM reports WHERE state='queued' ORDER BY changed LIMIT 1").get();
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
      (?=1 AND state IN ('pr','failed','no-change') AND COALESCE(notified,'')<>state) ORDER BY changed LIMIT 10`)
      .all(canAssign ? 1 : 0);
    for (const report of pending) await notify(report).catch(() => console.error(`Telegram notification pending for ${short(report.id)}`));
    if (config.localQueue) {
      const updates = db.prepare(`SELECT * FROM release_reviews WHERE state IN ('review','approved','rejected','stale','published','failed')
        AND COALESCE(notified,'')<>state ORDER BY changed LIMIT 5`).all();
      for (const item of updates) {
        const status = { review: `Chờ duyệt v${item.version}\n${item.title}\nCommit ${item.commit_sha.slice(0,8)}${item.rollback_tag ? ` · Dựng lại từ ${item.rollback_tag}` : ""}\nBấm duyệt để đưa bản dựng đã kiểm tra lên main và phát hành cập nhật.`,
          approved: `Đã duyệt v${item.version}. Đang chờ lượt phát hành.`, rejected: `Đã từ chối v${item.version}.`,
          stale: `v${item.version} cần dựng và duyệt lại vì nhánh main hoặc bản phát hành đã thay đổi.`,
          published: `Đã phát hành v${item.version}.\n${item.link}`, failed: `Phát hành v${item.version} gặp lỗi. Cần kiểm tra trước khi thử lại.` };
        const buttons = item.state === "review" ? [[{text: `Duyệt phát hành v${item.version}`, callback_data: `release:approve:${item.id}`},
          {text: "Từ chối", callback_data: `release:reject:${item.id}`}], [versionMenu]] : [[versionMenu]];
        const report = item.report && get(item.report);
        const source = report && db.prepare("SELECT source_message FROM telegram_reports WHERE report_id=?").get(report.id);
        const replyTo = source?.source_message ?? report?.message;
        try {
          const reply = replyTo ? {message_id: replyTo, allow_sending_without_reply: true} : undefined;
          const preview = resolve(item.folder, `preview-sidebar-${item.version}.png`);
          const previewSize = item.state === "review" ? (await stat(preview).catch(() => null))?.size : 0;
          if (previewSize > 0 && previewSize <= 1024 * 1024) {
            const form = new FormData();
            form.set("chat_id", config.chatId);
            form.set("caption", status[item.state]);
            form.set("reply_markup", JSON.stringify({inline_keyboard: buttons}));
            if (reply) form.set("reply_parameters", JSON.stringify(reply));
            form.set("photo", new Blob([await readFile(preview)], {type:"image/png"}), "preview.png");
            await telegram("sendPhoto", form, true);
          } else {
            await send(status[item.state], {reply_markup: {inline_keyboard: buttons}, ...(reply ? {reply_parameters: reply} : {})});
          }
          db.prepare("UPDATE release_reviews SET notified=? WHERE id=? AND state=?").run(item.state, item.id, item.state);
        } catch { console.error(`Telegram release notification pending for ${item.id}`); }
      }
      const failures = db.prepare(`SELECT id,tag FROM release_rollbacks WHERE state='failed' AND notified IS NULL LIMIT 5`).all();
      for (const item of failures) {
        try {
          await send(`Chưa dựng được bản quay về ${item.tag} · #${item.id}. Bản đang phát hành chưa thay đổi.`,
            {reply_markup:{inline_keyboard:[[versionMenu]]}});
          db.prepare("UPDATE release_rollbacks SET notified='failed' WHERE id=?").run(item.id);
        } catch { console.error(`Telegram rollback notification pending for ${item.id}`); }
      }
    }
  }
  return { server, poll, tick, processUpdate, checkAutomationRepo };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const config = loadConfig(process.env);
  const host = process.env.HOST || "127.0.0.1";
  if (config.telegramOnly && !["127.0.0.1", "::1"].includes(host)) throw new Error("Telegram-only test mode requires a loopback address");
  const dir = resolve(process.env.HBG_FEEDBACK_DATA || ".local/feedback");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const service = createFeedbackService(config, new DatabaseSync(resolve(dir, "feedback.sqlite")));
  if (!config.telegramOnly) await service.checkAutomationRepo();
  service.server.listen(Number(process.env.PORT || 8787), host, () => console.log("HBG feedback listening"));
  async function loop(work, delay) {
    while (true) {
      try { await work(); } catch { console.error("Feedback background operation will retry"); }
      await new Promise(resolveDelay => setTimeout(resolveDelay, delay));
    }
  }
  void loop(service.poll, 1500);
  void loop(service.tick, 3000);
}
