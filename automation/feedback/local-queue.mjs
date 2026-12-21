import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

const imageExt = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

function matchesImage(data, ext) {
  if (ext === "png") return data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  if (ext === "jpg") return data.subarray(0, 3).toString("hex") === "ffd8ff";
  if (ext === "webp") return data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP";
  return ext === "gif" && /^GIF8[79]a$/.test(data.subarray(0, 6).toString());
}

async function downloadImages(db, id, code) {
  const refs = db.prepare("SELECT file_id,mime_type FROM telegram_images WHERE report_id=? ORDER BY rowid LIMIT 12").all(id);
  const token = process.env.HBG_TELEGRAM_BOT_TOKEN;
  if (!/^\d+:[\w-]+$/.test(token ?? "")) throw new Error("Telegram token is unavailable.");
  const dir = resolve(".local", "feedback-attachments", code);
  const paths = [];
  for (const {file_id, mime_type} of refs) {
    const ext = imageExt[mime_type];
    if (!ext) continue;
    const options = { redirect: "error", signal: AbortSignal.timeout(12_000) };
    const info = await fetch(`https://api.telegram.org/bot${token}/getFile`, { ...options, method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({file_id}) }).catch(() => null);
    const data = await info?.json().catch(() => null);
    const file = data?.result?.file_path;
    const maxBytes = 8 * 1024 * 1024;
    if (!data?.ok || !/^[a-z]+\/file_\d+\.[a-z\d]+$/i.test(file ?? "") || (data.result.file_size ?? 0) > maxBytes)
      throw new Error("Could not retrieve a supported Telegram attachment.");
    const reply = await fetch(`https://api.telegram.org/file/bot${token}/${file}`, options).catch(() => null);
    if (!reply?.ok || Number(reply.headers.get("content-length") ?? 0) > maxBytes)
      throw new Error("Could not download Telegram attachment.");
    const image = Buffer.from(await reply.arrayBuffer().catch(() => new ArrayBuffer(0)));
    if (image.length > maxBytes || !matchesImage(image, ext)) throw new Error("Telegram attachment had an unexpected format or size.");
    await mkdir(dir, {recursive:true});
    const destination = resolve(dir, `image-${paths.length + 1}.${ext}`);
    await writeFile(destination, image);
    paths.push(destination);
  }
  return paths;
}

async function main() {
  if (process.env.HBG_FEEDBACK_LOCAL_QUEUE !== "1" || process.env.HBG_FEEDBACK_TELEGRAM_ONLY !== "1")
    throw new Error("Enable the local queue before taking ownership of a report.");
  const db = new DatabaseSync(resolve(process.env.HBG_FEEDBACK_DATA || ".local/feedback", "feedback.sqlite"));
  try {
    db.exec("PRAGMA busy_timeout=5000;");
    const [action, code, url] = process.argv.slice(2);
    if (action === "list") {
      console.log(JSON.stringify(db.prepare("SELECT substr(id,1,8) AS code,state FROM reports WHERE state IN ('queued','running') ORDER BY changed").all()));
      return;
    }
    if (!/^[\da-f]{8}$/.test(code ?? "")) throw new Error("An exact eight-character report code is required.");
    const matches = db.prepare("SELECT id, state, run, body, note FROM reports WHERE substr(id,1,8)=?").all(code);
    if (matches.length !== 1) throw new Error("The report code must match exactly one record.");
    const { id, state, run, body, note } = matches[0];
    if (action === "read" || action === "assets") {
      if (state !== "running" || run !== "local-codex") throw new Error("Take ownership of the report first.");
      console.log(JSON.stringify(action === "read" ? { ...JSON.parse(body), note } : await downloadImages(db, id, code)));
      return;
    }
    const changed = Math.floor(Date.now() / 1000);
    let update;
    if (action === "start") {
      update = db.prepare(`UPDATE reports SET state='running', run='local-codex', notified=NULL, changed=?
        WHERE id=? AND state IN ('new','queued','failed','no-change')`).run(changed, id);
    } else if (action === "pr") {
      if (!/^https:\/\/github\.com\/quihuan95\/hbg-video-studio-2\/pull\/\d+$/.test(url ?? ""))
        throw new Error("Expected an HBG GitHub pull request URL.");
      update = db.prepare(`UPDATE reports SET state='pr', pr=?, changed=?
        WHERE id=? AND state='running' AND run='local-codex'`).run(url, changed, id);
    } else if (["failed", "no-change"].includes(action)) {
      update = db.prepare(`UPDATE reports SET state=?, changed=? WHERE id=? AND state='running' AND run='local-codex'`)
        .run(action, changed, id);
    } else {
      throw new Error("Expected list, start, read, assets, pr, failed or no-change.");
    }
    if (!update.changes) throw new Error("Report state does not allow this operation.");
    console.log(`#${code} ${action === "start" ? "running" : action === "pr" ? "draft PR recorded" : action}`);
  } finally { db.close(); }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
