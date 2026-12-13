// Build a standalone Pages archive. Publishing is explicit, never force-pushes,
// and uses Git's object database without switching branches or touching the index.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const site = path.join(root, "apps/studio/dist");
const archive = path.join(root, "dist/SlothTrip-Pages.zip");
const branch = "refs/heads/gh-pages";
function git(args, input, env = {}) {
  return execFileSync("git", args, {
    cwd: root,
    input,
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...env }
  }).trim();
}
const entries = [];
for (const file of readdirSync(site, { recursive: true, withFileTypes: true })) {
  const absolute = path.join(file.parentPath, file.name);
  const relative = path.relative(site, absolute).replaceAll("\\", "/");
  if (file.isDirectory() && relative === "assets") continue;
  if (
    !file.isFile() ||
    !/^(?:index\.html|sloth\.svg|\.nojekyll|assets\/(?:[a-zA-Z0-9_-]+\.(?:js|css)|west-lake-[a-zA-Z0-9_-]+\.json|world-places-[a-zA-Z0-9_-]+\.bin|credits-[a-zA-Z0-9_-]+\.txt))$/u.test(
      relative
    )
  ) {
    throw new Error("Unexpected file in Pages build: " + relative);
  }
  const body = readFileSync(absolute);
  const sha = git(["hash-object", "-w", "--stdin"], body);
  entries.push({ relative, sha });
}
const index = readFileSync(path.join(site, "index.html"), "utf8");
const names = entries.map((file) => file.relative);
const linked = [...index.matchAll(/(?:href|src)="([^"]+)"/gu)].map((m) => m[1]);
if (
  !names.includes(".nojekyll") ||
  !names.some((n) => n.startsWith("assets/credits-") && n.endsWith(".txt")) ||
  !names.some((n) => n.startsWith("assets/world-places-") && n.endsWith(".bin")) ||
  !names.some((name) => name.startsWith("assets/west-lake-") && name.endsWith(".json")) ||
  !linked.some((n) => n.endsWith(".js")) ||
  !linked.some((n) => n.endsWith(".css")) ||
  linked.some((n) => !n.startsWith("./") || !names.includes(n.slice(2)))
) {
  throw new Error("Pages requires relative, complete local assets and .nojekyll");
}

function tree(directory) {
  return git(["mktree"], directory.map((line) => line + "\n").join(""));
}
const assets = tree(
  entries
    .filter((e) => e.relative.startsWith("assets/"))
    .map((e) => "100644 blob " + e.sha + "\t" + path.basename(e.relative))
);
const snapshot = tree([
  ...entries
    .filter((e) => !e.relative.includes("/"))
    .map((e) => "100644 blob " + e.sha + "\t" + e.relative),
  "040000 tree " + assets + "\tassets"
]);
mkdirSync(path.dirname(archive), { recursive: true });
// The standalone tree has no repository .gitattributes. Keep the exact Vite bytes on Windows.
git(["-c", "core.autocrlf=false", "archive", "--format=zip", "--output=" + archive, snapshot]);
process.stdout.write(`Pages tree ${snapshot} · ${names.length} files\n${archive}\n`);

if (process.argv.includes("--publish")) {
  const remote = git(["remote", "get-url", "--push", "origin"]);
  if (
    !/^(?:https:\/\/github\.com\/|git@github\.com:)treehey\/slothtrip(?:\.git)?$/iu.test(remote)
  ) {
    throw new Error("Unexpected publishing remote. Expected treehey/slothtrip.");
  }
  const previous = git(["ls-remote", "--heads", "origin", branch]).split(/\s/u)[0];
  if (previous) {
    git(["fetch", "--no-tags", "origin", branch]);
    if (git(["rev-parse", "FETCH_HEAD"]) !== previous)
      throw new Error("Pages changed. Retry with the current branch.");
    if (git(["rev-parse", previous + "^{tree}"]) === snapshot) {
      process.stdout.write("Pages is already up to date.\n");
      process.exit(0);
    }
  }
  const author = "SlothTrip Pages";
  const email = "148967649+treehey@users.noreply.github.com";
  const sha = git(
    [
      "commit-tree",
      snapshot,
      ...(previous ? ["-p", previous] : []),
      "-m",
      "Publish SlothTrip Studio"
    ],
    undefined,
    {
      GIT_AUTHOR_NAME: author,
      GIT_COMMITTER_NAME: author,
      GIT_AUTHOR_EMAIL: email,
      GIT_COMMITTER_EMAIL: email
    }
  );
  git(["push", "origin", sha + ":" + branch]);
  process.stdout.write("Published standalone site commit " + sha + "\n");
}
