import { randomUUID } from "node:crypto";

export const releaseTag = /^v\d{1,6}\.\d{1,6}\.\d{1,6}$/;
export const releaseId = /^[a-f0-9]{12}$/;
export const versionsFiles = version => [`HBG-Studio-Setup-${version}.exe`, `HBG-Studio-Portable-${version}.exe`, "hbg-update.json"];
export const clock = () => Math.floor(Date.now() / 1000);

export function migrateReleases(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS release_reviews (
    id TEXT PRIMARY KEY, version TEXT NOT NULL, base TEXT NOT NULL, commit_sha TEXT NOT NULL,
    folder TEXT NOT NULL, manifest_hash TEXT NOT NULL, title TEXT NOT NULL, report TEXT,
    rollback_tag TEXT, state TEXT NOT NULL, notified TEXT, changed INTEGER NOT NULL, link TEXT
  ); CREATE TABLE IF NOT EXISTS release_rollbacks (
    id TEXT PRIMARY KEY, tag TEXT NOT NULL, state TEXT NOT NULL, changed INTEGER NOT NULL, notified TEXT
  ); CREATE UNIQUE INDEX IF NOT EXISTS active_release_version ON release_reviews(version)
    WHERE state NOT IN ('rejected','stale');
  CREATE UNIQUE INDEX IF NOT EXISTS active_rollback_target ON release_rollbacks(tag)
    WHERE state IN ('queued','building');`);
  if (!db.prepare("PRAGMA table_info(release_rollbacks)").all().some(column => column.name === "notified"))
    db.exec("ALTER TABLE release_rollbacks ADD COLUMN notified TEXT");
}

export const newReleaseId = () => randomUUID().replaceAll("-", "").slice(0, 12);

export function decideRelease(db, id, decision) {
  if (!releaseId.test(id) || !["approved", "rejected"].includes(decision)) return undefined;
  const result = db.prepare(`UPDATE release_reviews SET state=?, changed=? WHERE id=? AND state='review' RETURNING version,report`)
    .get(decision, clock(), id);
  if (decision === "rejected" && result?.report)
    db.prepare("UPDATE reports SET state='release-rejected',changed=? WHERE id=? AND state='release-review'").run(clock(), result.report);
  return result;
}

export function queueRollback(db, tag) {
  if (!releaseTag.test(tag)) return undefined;
  const id = newReleaseId();
  return db.prepare(`INSERT OR IGNORE INTO release_rollbacks (id,tag,state,changed) VALUES (?, ?, 'queued', ?) RETURNING id`)
    .get(id, tag, clock());
}

export async function publishedVersions(fetcher = fetch) {
  const response = await fetcher("https://api.github.com/repos/quihuan95/hbg-video-studio-2/releases?per_page=30", {
    redirect: "error", signal: AbortSignal.timeout(8000), headers: { Accept: "application/vnd.github+json", "User-Agent": "hbg-feedback" },
  });
  if (!response.ok) throw new Error(`GitHub releases: HTTP ${response.status}`);
  const releases = await response.json();
  return releases.filter(release => !release.draft && !release.prerelease && releaseTag.test(release.tag_name) &&
    versionsFiles(release.tag_name.slice(1)).every(name => release.assets.some(asset => asset.state === "uploaded" && asset.name === name)))
    .sort((a, b) => b.tag_name.localeCompare(a.tag_name, "en", {numeric:true}));
}
