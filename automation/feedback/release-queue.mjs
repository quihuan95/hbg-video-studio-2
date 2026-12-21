import { createHash, verify } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { clock, migrateReleases, newReleaseId, releaseId, releaseTag, versionsFiles } from "./release-store.mjs";

const repository = "quihuan95/hbg-video-studio-2";
const remote = `https://github.com/${repository}.git`;
const api = `https://api.github.com/repos/${repository}`;
const sha = /^[\da-f]{40}$/;
const digest = /^[\da-f]{64}$/;
const gitEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^(HBG_(TELEGRAM|FEEDBACK)_|OPENAI_|CODEX_API_KEY|GH_TOKEN|GITHUB_TOKEN)/i.test(name))),
  GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };

function git(args, input) {
  try {
    return execFileSync("git", args, { env: gitEnv, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 120_000 }).trim();
  } catch { throw new Error(`Git ${args[0]} failed. Check the candidate, repository access and branch rules.`); }
}

function currentMain() {
  const base = git(["ls-remote", remote, "refs/heads/main"]).split(/\s+/)[0];
  if (!sha.test(base)) throw new Error("Could not verify GitHub main.");
  return base;
}

function versionOrder(first, second) {
  const a = first.replace(/^v/, "").split(".").map(Number);
  const b = second.replace(/^v/, "").split(".").map(Number);
  return (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);
}

async function fileHash(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function localArtifactFolder(folder) {
  const actual = await realpath(folder);
  const root = await realpath(resolve(".local"));
  const location = relative(root, actual);
  if (!location || location === ".." || location.startsWith(`..${sep}`) || isAbsolute(location))
    throw new Error("Build output must be in the local feedback workspace.");
  return actual;
}

async function artifacts(folder, version, expectedHash) {
  const directory = await localArtifactFolder(folder);
  const names = versionsFiles(version);
  const files = [];
  for (const name of names) {
    const path = resolve(directory, name);
    if (relative(directory, await realpath(path)) !== basename(path)) throw new Error("Artifact links are not accepted.");
    const info = await stat(path);
    if (!info.isFile() || !info.size || info.size > 2_000_000_000 || (name.endsWith(".json") && info.size > 64_000))
      throw new Error(`Invalid build artifact ${name}.`);
    files.push({name, path, size: info.size, sha256: await fileHash(path)});
  }
  const manifest = files[2];
  if (expectedHash && manifest.sha256 !== expectedHash) throw new Error("The approved update manifest has changed.");
  const { payload, signature } = JSON.parse(await readFile(manifest.path, "utf8"));
  const { key } = JSON.parse(await readFile("shared/release-key.json", "utf8"));
  if (typeof payload !== "string" || typeof signature !== "string" || !verify(null, Buffer.from(payload), key, Buffer.from(signature, "base64")))
    throw new Error("The Windows update manifest signature is invalid.");
  const release = JSON.parse(payload);
  if (release.version !== version || !["Setup", "Portable"].every((kind, i) =>
    digest.test(release[kind]?.sha256) && release[kind].sha256 === files[i].sha256 && release[kind].size === files[i].size))
    throw new Error("The signed manifest does not match the build artifacts.");
  return { directory, files, hash: manifest.sha256 };
}

function githubCredential() {
  const result = git(["credential", "fill"], `protocol=https\nhost=github.com\npath=${repository}.git\n\n`);
  const password = /^password=(.+)$/m.exec(result)?.[1]?.trim();
  if (!password) throw new Error("GitHub authentication is unavailable on this machine.");
  return password;
}

async function github(url, token, method = "GET", json, file) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "hbg-feedback-release" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  if (file) Object.assign(headers, { "Content-Type": file.name.endsWith(".json") ? "application/json" : "application/octet-stream",
    "Content-Length": String(file.size) });
  const response = await fetch(url, {method, headers, redirect: "error", signal: AbortSignal.timeout(file ? 1_800_000 : 20_000),
    body: file ? createReadStream(file.path) : json ? JSON.stringify(json) : undefined, ...(file ? {duplex:"half"} : {})})
    .catch(() => { throw new Error(`GitHub ${method} connection failed.`); });
  if (!response.ok) throw new Error(`GitHub ${method} returned HTTP ${response.status}.`);
  return response.json();
}

class StaleRelease extends Error {}

async function publish(db, id) {
  const item = db.prepare(`UPDATE release_reviews SET state='publishing', changed=? WHERE id=? AND state='approved' RETURNING *`).get(clock(), id);
  if (!item) throw new Error("Only a release approved in Telegram can be published.");
  try {
    const { files } = await artifacts(item.folder, item.version, item.manifest_hash);
    const tag = `v${item.version}`;
    if (!releaseTag.test(tag) || !sha.test(item.commit_sha) || !sha.test(item.base)) throw new Error("Invalid candidate metadata.");
    const token = githubCredential();
    const releases = await github(`${api}/releases?per_page=30`, token);
    const existing = releases.find(release => release.tag_name === tag);
    let release = existing;
    if (release && release.target_commitish !== item.commit_sha) throw new StaleRelease("The version already exists for another commit.");
    const newest = await github(`${api}/releases/latest`, token);
    if (versionOrder(tag, newest.tag_name) <= 0 && (newest.tag_name !== tag || !existing || release.draft))
      throw new StaleRelease("The candidate version must be newer than the published version.");
    const main = currentMain();
    if (main !== item.base && main !== item.commit_sha) throw new StaleRelease("GitHub main changed after review.");
    git(["merge-base", "--is-ancestor", item.base, item.commit_sha]);
    if (main !== item.commit_sha) git(["push", remote, `${item.commit_sha}:refs/heads/main`]);
    if (currentMain() !== item.commit_sha) throw new StaleRelease("GitHub main changed before release upload.");
    release ??= await github(`${api}/releases`, token, "POST", { tag_name: tag, target_commitish: item.commit_sha,
      name: `HBG Studio ${tag}`, body: item.title, draft: true, prerelease: false });
    if (!Number.isSafeInteger(release.id)) throw new Error("Invalid GitHub release ID.");
    const assets = () => github(`${api}/releases/${release.id}/assets`, token);
    const uploaded = await assets();
    for (const file of files) {
      const previous = uploaded.find(asset => asset.name === file.name);
      if (previous) {
        if (previous.state !== "uploaded" || previous.size !== file.size || previous.digest !== `sha256:${file.sha256}`)
          throw new Error(`Release already contains a mismatched ${file.name}.`);
      } else if (release.draft) {
        const url = `https://uploads.github.com/repos/${repository}/releases/${release.id}/assets?name=${encodeURIComponent(file.name)}`;
        const result = await github(url, token, "POST", undefined, file);
        if (result.state !== "uploaded" || result.size !== file.size || result.digest !== `sha256:${file.sha256}`)
          throw new Error(`GitHub did not confirm the integrity of ${file.name}.`);
      } else throw new Error("Published release is missing an expected artifact.");
    }
    if (currentMain() !== item.commit_sha) throw new StaleRelease("GitHub main changed before publication.");
    if (release.draft) release = await github(`${api}/releases/${release.id}`, token, "PATCH", { draft: false, make_latest: "true" });
    if (release.draft || release.tag_name !== tag) throw new Error("GitHub did not confirm publication.");
    const link = `https://github.com/${repository}/releases/tag/${tag}`;
    db.prepare("UPDATE release_reviews SET state='published', link=?, changed=? WHERE id=?").run(link, clock(), id);
    if (item.report) db.prepare("UPDATE reports SET state='release-published',changed=? WHERE id=? AND state='release-review'").run(clock(), item.report);
    console.log(link);
  } catch (error) {
    db.prepare("UPDATE release_reviews SET state=?, changed=? WHERE id=?").run(error instanceof StaleRelease ? "stale" : "failed", clock(), id);
    throw error;
  }
}

async function main() {
  if (process.env.HBG_FEEDBACK_LOCAL_QUEUE !== "1") throw new Error("Enable the HBG local queue first.");
  const db = new DatabaseSync(resolve(process.env.HBG_FEEDBACK_DATA || ".local/feedback", "feedback.sqlite"));
  try {
    db.exec("PRAGMA busy_timeout=5000;");
    migrateReleases(db);
    const [action, version, commit, folder, title, reportCode, rollbackId] = process.argv.slice(2);
    if (action === "list") {
      console.log(JSON.stringify({releases: db.prepare("SELECT id,version,state,rollback_tag FROM release_reviews WHERE state IN ('approved','publishing','review') ORDER BY changed").all(),
        rollbacks: db.prepare("SELECT id,tag,state FROM release_rollbacks WHERE state IN ('queued','building') ORDER BY changed").all()}));
    } else if (action === "review") {
      if (!releaseTag.test(`v${version}`) || !sha.test(commit ?? "") || !folder || !title || title.length > 500)
        throw new Error("Expected review VERSION COMMIT OUTPUT_DIR TITLE [REPORT_CODE] [ROLLBACK_ID].");
      if (JSON.parse(git(["show", `${commit}:package.json`])).version !== version)
        throw new Error("Commit package version does not match the candidate.");
      const base = currentMain();
      if (base === commit) throw new Error("Candidate is already on main.");
      git(["merge-base", "--is-ancestor", base, commit]);
      const newest = await github(`${api}/releases/latest`);
      if (versionOrder(version, newest.tag_name) <= 0) throw new Error("Use a version higher than the current GitHub release.");
      const {directory, hash} = await artifacts(folder, version);
      let report = null;
      if (reportCode && reportCode !== "-") {
        if (!/^[\da-f]{8}$/.test(reportCode)) throw new Error("Invalid report code.");
        const matches = db.prepare("SELECT id FROM reports WHERE substr(id,1,8)=?").all(reportCode);
        if (matches.length !== 1) throw new Error("Report not found uniquely.");
        report = matches[0].id;
      }
      const rollback = rollbackId ? db.prepare("SELECT tag FROM release_rollbacks WHERE id=? AND state='building'").get(rollbackId) : null;
      if (rollbackId && !rollback) throw new Error("Rollback request must be claimed first.");
      const id = newReleaseId();
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(`INSERT INTO release_reviews (id,version,base,commit_sha,folder,manifest_hash,title,report,rollback_tag,state,changed)
          VALUES (?,?,?,?,?,?,?,?,?,'review',?)`).run(id, version, base, commit, directory, hash, title, report, rollback?.tag ?? null, clock());
        if (report) db.prepare("UPDATE reports SET state='release-review',changed=? WHERE id=?").run(clock(), report);
        if (rollbackId) db.prepare("UPDATE release_rollbacks SET state='review',changed=? WHERE id=?").run(clock(), rollbackId);
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
      console.log(`v${version} awaiting Telegram approval (${id})`);
    } else if (action === "publish" && releaseId.test(version ?? "")) {
      await publish(db, version);
    } else if (["claim-rollback", "fail-rollback"].includes(action) && releaseId.test(version ?? "")) {
      const from = action === "claim-rollback" ? "queued" : "building";
      const to = action === "claim-rollback" ? "building" : "failed";
      const result = db.prepare("UPDATE release_rollbacks SET state=?,changed=? WHERE id=? AND state=? RETURNING tag")
        .get(to, clock(), version, from);
      if (!result) throw new Error("Rollback request is unavailable.");
      console.log(JSON.stringify(result));
    } else throw new Error("Expected list, review, publish, claim-rollback or fail-rollback.");
  } finally { db.close(); }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
