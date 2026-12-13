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
  ".json": "application/json",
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
  await expect(page.getByLabel("西湖离线地图")).toBeVisible();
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
  await expect(page.locator(".walking-leg")).toHaveCount(3);
  await expect(page.locator(".ride")).toContainText("待核对");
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

test("fits both walks, switches the selected day and redraws when a stop changes", async ({
  page
}) => {
  await page.goto(base + "?demo=1&map=all&studio-test=e2e-m4-map");
  await expect(page.getByRole("heading", { name: "全程路线" })).toBeVisible();
  await expect(page.locator(".walking-leg")).toHaveCount(6);
  await expect(page.locator(".geo-node")).toHaveCount(8);
  const marker = button(page, "第 2 天 · 4 · 柳浪闻莺");
  await marker.click();
  await expect(
    page.getByRole("navigation").getByRole("button", { name: /第 2 天/ })
  ).toHaveAttribute("aria-current", "date");
  await expect(page.getByLabel("项目名称")).toHaveValue("柳浪闻莺");
  await expect(page.locator(".place-main").last()).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".walking-leg")).toHaveCount(3);
  await page.locator(".place-main").first().click();
  await expect(button(page, "1 · 花港观鱼")).toHaveAttribute("aria-pressed", "true");
  await button(page, "收起详情").click();
  await button(page, "日程").click();
  const before = await page.locator(".walking-leg polyline").first().getAttribute("points");
  await button(page, "放大地图").click();
  await button(page, "回到路线范围").click();
  await button(page, "地图选点").click();
  await page.getByLabel("西湖离线地图").click({ position: { x: 165, y: 146 } });
  await button(page, "在这里添加").click();
  await page.getByLabel("地点名称").fill("我选的位置");
  await button(page, "加入路线").click();
  await expect(button(page, "5 · 我选的位置")).toBeVisible();
  await expect(page.locator(".straight-leg")).toHaveCount(1);
  await expect(page.locator(".direct-km")).not.toContainText("km");
  await button(page, "撤销").click();
  await expect(page.locator(".straight-leg")).toHaveCount(0);
  await expect(page.locator(".walking-leg polyline").first()).toHaveAttribute("points", before!);
  await button(page, "显示备选").click();
  await button(page, "备选 · 中国丝绸博物馆").click();
  await button(page, "加入当天").click();
  await expect(page.locator(".stop-main").last()).toContainText("中国丝绸博物馆");
  await expect(page.locator(".walking-leg")).toHaveCount(4);
});
test("recognizes local notes only on request and saves an editable, transferable route", async ({
  page
}) => {
  await page.goto(base + "?guide=1&studio-test=e2e-m4-map-notes");
  await page
    .getByLabel("攻略原文")
    .fill("杭州的第一天从断桥去平湖秋月，第二天雷峰塔，备选灵隐寺。");
  await button(page, "提取 4 处杭州地名，先看路线").click();
  await expect(page.getByLabel("每日路线")).toHaveValue(/第2天：雷峰塔/);
  await expect(page.getByRole("checkbox", { name: /杭州西湖/ })).toBeChecked();
  await button(page, "预览路线").click();
  await expect(page.getByRole("dialog")).toContainText("含坐标 4 处");
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await expect(page.locator(".walking-leg")).toHaveCount(1);
  await button(page, "添加地点").click();
  await page.getByLabel("地点名称").fill("西泠");
  await button(page, "西泠印社").click();
  await button(page, "加入路线").click();
  await expect(page.locator(".walking-leg")).toHaveCount(2);
  await button(page, "导出 JSON").click();
  const download = page.waitForEvent("download");
  await button(page, "下载 JSON").click();
  const stream = await (await download).createReadStream();
  const doc = JSON.parse(Buffer.concat(await stream.toArray()).toString("utf8"));
  expect(doc.places.map((p: { geo: { crs: string } }) => p.geo.crs)).toEqual(
    Array(5).fill("WGS84")
  );
});
test("keeps itinerary editing available after an unavailable local map asset", async ({ page }) => {
  const pattern = "**/assets/west-lake-*.json";
  await page.route(pattern, (r) => r.abort());
  await page.goto(base + "?demo=1&studio-test=e2e-m4-map-failure");
  await expect(page.getByText(/底图加载失败/)).toBeVisible();
  await button(page, "2 · 平湖秋月").click();
  await expect(page.getByLabel("项目名称")).toHaveValue("平湖秋月");
  await page.unroute(pattern);
  await button(page, "重试底图").click();
  await expect(page.locator(".walking-leg")).toHaveCount(3);
  await expect(button(page, "2 · 平湖秋月")).toHaveAttribute("aria-pressed", "true");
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
    await expect(page.getByLabel("西湖离线地图")).toBeVisible();
    await expect(page.locator(".geo-node")).toHaveCount(4);
    for (const node of await page.locator(".geo-node").all()) await node.click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("navigation").getByText("第 1 天").click();
    await button(page, "游览顺序").click();
    await expect(button(page, "第 1 站 断桥")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByRole("link", { name: "回到首页" }).click();
  await expect(page.getByRole("link", { name: "体验互动 Demo" })).toBeVisible();
});
