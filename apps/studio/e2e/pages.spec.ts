import { expect, test, type Page } from "@playwright/test";
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// Emulate Pages with no SPA fallback and no assets at the domain root.
const site = path.resolve("apps/studio/dist");
const prefix = "/slothtrip/";
const files = new Map<string, Buffer>();
const types: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".html": "text/html"
};
let base: string;
const server = createServer((req, res) => {
  const url = new URL(req.url!, "http://127.0.0.1");
  const key = url.pathname === prefix ? prefix + "index.html" : url.pathname;
  const data = files.get(key);
  if (!data) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": types[path.extname(key)]! + "; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(data);
});
test.beforeAll(async () => {
  for (const file of [
    "index.html",
    "sloth.svg",
    ...readdirSync(path.join(site, "assets")).map((name) => "assets/" + name)
  ]) {
    files.set(prefix + file, readFileSync(path.join(site, file)));
  }
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Pages test host did not start");
  base = "http://127.0.0.1:" + address.port + prefix;
});
test.afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
test("loads under the project path, changes the demo, resets it and leaves personal work alone", async ({
  page
}) => {
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("response", (r) => {
    if (!r.ok()) failures.push(r.url());
  });
  page.on("request", (r) => {
    if (!r.url().startsWith(base)) failures.push(r.url());
  });
  const landing = base + "?studio-test=e2e-m4-pages";
  await page.goto(landing);
  await button(page, "整理我的攻略").click();
  await button(page, "直接写或粘贴路线").click();
  await page.getByLabel("每日路线").fill("标题：我的原行程\n第1天：不会被覆盖的草稿");
  await button(page, "预览路线").click();
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await button(page, "回到首页").click();
  await page.getByRole("link", { name: "体验互动 Demo" }).click();
  await expect(page).toHaveURL(base + "?demo=1&studio-test=e2e-m4-pages");
  await expect(page.getByText("互动演示")).toBeVisible();
  await expect(page.getByText("已保存到本机")).toHaveCount(0);
  await expect(page.locator(".geo-node")).toHaveCount(4);
  await expect(page.locator(".direct-km")).toContainText("km");
  await button(page, "看攻略原文").click();
  await expect(page.getByRole("dialog")).toContainText("手工整理");
  await button(page, "回到路线").click();
  await button(page, "2 · 平湖秋月").click();
  await button(page, "用备选替换").click();
  await page.getByLabel("换成哪个地方").selectOption({ label: "浙江省博物馆" });
  await button(page, "确认替换").click();
  await expect(page.locator(".stop-main").nth(1)).toContainText("浙江省博物馆");
  await button(page, "导出").click();
  const pending = page.waitForEvent("download");
  await button(page, "下载 JSON").click();
  const download = await pending;
  const data = Buffer.concat(await (await download.createReadStream()).toArray()).toString("utf8");
  expect(JSON.parse(data).days[0].items[1].title).toBe("浙江省博物馆");
  expect(data).not.toContain("不会被覆盖的草稿");
  await button(page, "重置演示").click();
  await expect(page.locator(".stop-main").nth(1)).toContainText("平湖秋月");
  await page.getByRole("link", { name: "开始规划" }).click();
  await expect(page.getByLabel("攻略原文")).toBeVisible();
  await button(page, "关闭").click();
  await page.reload();
  await expect(page.locator(".stop-main")).toContainText("不会被覆盖的草稿");
  expect(failures).toEqual([]);
});

test("opens the shared demo URL directly without IndexedDB and fits desktop and phone widths", async ({
  page
}) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  await page.goto(base + "?demo=1&studio-test=e2e-m4-pages-direct");
  await expect(page.getByText("杭州 · 西湖慢游")).toBeVisible();
  await expect(page.getByText(/仅在内存中/)).toHaveCount(0);
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByRole("navigation").getByText("第 2 天").click();
    await expect(page.locator(".geo-node")).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("navigation").getByText("第 1 天").click();
    await button(page, "游览顺序").click();
    await expect(button(page, "第 1 站 断桥")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByRole("link", { name: "回到首页" }).click();
  await expect(page.getByRole("link", { name: "体验互动 Demo" })).toBeVisible();
});
