import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import console from "node:console";
import { spawn } from "node:child_process";
const host = "127.0.0.1";
const port = 5189;
const origin = "http://" + host + ":" + port;
const app = path.resolve(
  import.meta.dirname,
  process.argv.includes("--project") ? "../apps/studio/dist" : "../app"
);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".bin": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml"
};
const files = new Map();
for (const file of [
  "index.html",
  "sloth.svg",
  ...fs
    .readdirSync(path.join(app, "assets"))
    .filter((name) =>
      /^(?:[a-zA-Z0-9_-]+\.(css|js)|west-lake-[a-zA-Z0-9_-]+\.json|world-places-[a-zA-Z0-9_-]+\.bin|credits-[a-zA-Z0-9_-]+\.txt)$/.test(
        name
      )
    )
    .map((name) => "assets/" + name)
]) {
  files.set("/" + file, {
    body: fs.readFileSync(path.join(app, file)),
    type: mime[path.extname(file)]
  });
}
files.set("/", files.get("/index.html"));
function show() {
  console.log("SlothTrip Studio  " + origin + "/");
  if (process.argv.includes("--open") && process.platform === "win32") {
    const browser = spawn("explorer.exe", [origin + "/"], { windowsHide: true, stdio: "ignore" });
    browser.on("error", () => console.log("Open the address above in your browser."));
    browser.unref();
  }
}
const server = http.createServer((req, res) => {
  const file = files.get(req.url.split("?")[0]);
  if (!file || req.headers.host !== host + ":" + port || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": file.type,
    "Content-Length": file.body.length,
    "X-SlothTrip": "studio",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY"
  });
  res.end(req.method === "HEAD" ? undefined : file.body);
});
server.on("error", async (err) => {
  if (err.code === "EADDRINUSE") {
    try {
      const previous = await globalThis.fetch(origin + "/", {
        method: "HEAD",
        signal: globalThis.AbortSignal.timeout(1500),
        redirect: "error"
      });
      if (previous.headers.get("X-SlothTrip") === "studio") {
        show();
        return;
      }
    } catch {
      // An unrelated process may be listening. Report the original port error below.
    }
  }
  console.error("Unable to start on " + origin + ". " + err.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  show();
  console.log("Keep this window open while editing. Press Ctrl+C to stop.");
});
