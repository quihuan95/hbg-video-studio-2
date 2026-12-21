import { execFileSync } from "node:child_process";
import { mkdir, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { publishedVersions, releaseId, releaseTag } from "./release-store.mjs";

const root = resolve(".");
const service = resolve("automation/feedback/release-queue.mjs");
const repository = "https://github.com/quihuan95/hbg-video-studio-2.git";
const env = {...Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^(HBG_(TELEGRAM|FEEDBACK)_|OPENAI_|CODEX_API_KEY|GH_TOKEN|GITHUB_TOKEN)/i.test(name))),
  GIT_TERMINAL_PROMPT:"0", GCM_INTERACTIVE:"never"};

function git(args, cwd = root) {
  return execFileSync("git", args, {cwd, env, encoding:"utf8", stdio:["ignore","pipe","pipe"], timeout:120_000}).trim();
}

function queue(args) {
  return execFileSync(process.execPath, [service, ...args], {cwd:root,
    env:{...env, HBG_FEEDBACK_LOCAL_QUEUE:process.env.HBG_FEEDBACK_LOCAL_QUEUE, HBG_FEEDBACK_DATA:process.env.HBG_FEEDBACK_DATA},
    encoding:"utf8", timeout:120_000}).trim();
}

function npm(task, cwd) {
  execFileSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", `npm ${task}`],
    {cwd, env, stdio:"inherit", timeout:2_400_000, windowsHide:true});
}

async function build(id) {
  if (!releaseId.test(id ?? "")) throw new Error("Expected a queued rollback ID.");
  const {tag} = JSON.parse(queue(["claim-rollback", id]));
  try {
    const releases = await publishedVersions();
    if (!releaseTag.test(tag) || !releases.slice(1).some(item => item.tag_name === tag))
      throw new Error("Rollback target is no longer an eligible older release.");
    git(["fetch", "--no-tags", repository, `refs/tags/${tag}:refs/tags/${tag}`, "refs/heads/main:refs/remotes/origin/main"]);
    const base = git(["rev-parse", "refs/remotes/origin/main"]);
    const old = git(["rev-parse", `refs/tags/${tag}^{commit}`]);
    const oldPackage = JSON.parse(git(["show", `${old}:package.json`]));
    if (oldPackage.version !== tag.slice(1)) throw new Error("Rollback tag and old application version disagree.");
    const currentPackage = JSON.parse(git(["show", `${base}:package.json`]));
    const db = new DatabaseSync(resolve(process.env.HBG_FEEDBACK_DATA || ".local/feedback", "feedback.sqlite"), {readOnly:true});
    let reserved;
    try { reserved = db.prepare("SELECT version FROM release_reviews WHERE state NOT IN ('rejected','stale')").all(); }
    finally { db.close(); }
    const lastVersion = [currentPackage.version, releases[0].tag_name.slice(1), ...reserved.map(item => item.version)]
      .filter(version => releaseTag.test(`v${version}`)).sort((a,b) => b.localeCompare(a,"en",{numeric:true}))[0];
    const [major, minor, patch] = lastVersion.split(".").map(Number);
    if (patch >= 999999) throw new Error("Choose a new minor version before rolling back.");
    const version = `${major}.${minor}.${patch+1}`;
    const workspace = resolve(".local", `rollback-${id}`);
    git(["worktree", "add", "--detach", workspace, base]);
    git(["restore", "--source", old, "--staged", "--worktree", "--", "src", "electron", "shared", "scripts", "tests", "public",
      "package.json", "package-lock.json", "tsconfig.json", "tsconfig.electron.json", "tsconfig.test.json", "vite.config.ts", "index.html"], workspace);
    git(["restore", "--source", base, "--staged", "--worktree", "--", "shared/release-key.json"], workspace);
    npm(`version ${version} --no-git-tag-version --ignore-scripts`, workspace);
    await mkdir(resolve(workspace, ".local"));
    await symlink(resolve(root, ".local", "brand"), resolve(workspace, ".local", "brand"), "junction");
    git(["add", "--", "package.json", "package-lock.json"], workspace);
    git(["commit", "-m", `Restore HBG Studio application from ${tag} in v${version}`], workspace);
    const candidate = git(["rev-parse", "HEAD"], workspace);
    npm("ci", workspace);
    npm("test", workspace);
    npm("run package", workspace);
    console.log(queue(["review", version, candidate, resolve(workspace,"release"), `Khôi phục mã ứng dụng từ ${tag}.`, "-", id]));
  } catch {
    queue(["fail-rollback", id]);
    throw new Error(`Rollback build ${id} failed. Inspect its local worktree or build output.`);
  }
}

build(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
