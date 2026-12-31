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
  ".bin": "application/octet-stream",
  ".txt": "text/plain",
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
test("keeps a road estimate through a reviewed TripSpec reply and rolls it back with history", async ({
  page,
  context
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const queries: URL[] = [];
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.route("https://routing.openstreetmap.de/**", (r) => {
    queries.push(new URL(r.request().url()));
    return r.fulfill({
      json: {
        code: "Ok",
        routes: [
          {
            legs: [
              {
                distance: 1850,
                duration: 1280,
                steps: [
                  {
                    geometry: {
                      coordinates: [
                        [104.02, 30.61],
                        [104.024, 30.616],
                        [104.03, 30.62]
                      ]
                    }
                  }
                ]
              }
            ]
          }
        ]
      }
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "?guide=reply&studio-test=e2e-m4-reply-roads");
  await page
    .getByLabel("每日路线")
    .fill("城市：成都\n第1天：*甲园 @WGS84(30.61,104.02)【私人备注】 → 乙园 @WGS84(30.62,104.03)");
  await button(page, "预览路线").click();
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(page.locator(".straight-leg")).toHaveCount(1);
  expect(queries).toHaveLength(0);
  await button(page, "步行").click();
  await expect(page.locator(".road-leg")).toHaveCount(1);
  await expect(page.locator(".straight-leg")).toHaveCount(0);
  expect(queries).toHaveLength(1);
  expect(queries[0]!.pathname).toContain(
    "/routed-foot/route/v1/foot/104.02000,30.61000;104.03000,30.62000"
  );
  expect(decodeURIComponent(queries[0]!.href)).not.toMatch(/甲园|私人备注|成都/);
  await page.getByText("分段详情", { exact: true }).click();
  await button(page, "写入行程 · 1 段步行").click();
  await expect(page.locator(".roads")).toContainText("已写入行程");
  await button(page, "交给 AI 继续改").click();
  await page.getByRole("button", { name: /完整 TripSpec/ }).click();
  await page.getByLabel("想再改什么？").fill("改名并保留所有交通");
  await button(page, "复制完整行程和要求").click();
  const content = await page.evaluate(() => navigator.clipboard.readText());
  expect(content).toContain("改名并保留所有交通");
  const doc = JSON.parse(content.split(/\r?\n\r?\n/u).at(-1)!);
  expect(doc.days[0].items[1].transport_from_previous).toMatchObject({
    distance_km: 1.85,
    duration_minutes: 21,
    status: "suggested",
    mode: "walk",
    source: "map"
  });
  expect(doc.days[0].items[0].notes).toBe("私人备注");
  doc.days[0].items[0].title = "甲园新门";
  doc.trip.budget_target = { amount: 680, currency: "CNY" };
  await button(page, "核对 AI 回复").click();
  await page
    .getByLabel("AI 返回的完整 TripSpec")
    .fill(JSON.stringify({ ...doc, trip: { ...doc.trip, id: "trip_other" } }));
  await button(page, "对比行程").click();
  await expect(page.getByRole("dialog")).toContainText("属于另一份行程");
  await expect(button(page, "确认应用新版")).toHaveCount(0);
  await button(page, "返回修改").click();
  await page.getByLabel("AI 返回的完整 TripSpec").fill(JSON.stringify(doc));
  await button(page, "对比行程").click();
  await expect(page.getByLabel("完整行程对比")).toContainText("甲园新门");
  await expect(button(page, "确认应用新版")).toBeDisabled();
  await page.getByRole("checkbox", { name: /我已核对/ }).check();
  await button(page, "确认应用新版").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(button(page, "1 · 甲园新门")).toBeVisible();
  await page.reload();
  await expect(button(page, "1 · 甲园新门")).toBeVisible();
  await expect(page.getByLabel("当天安排")).toContainText("21 分钟");
  await expect(page.getByLabel("当天安排")).toContainText("私人备注");
  await page.goto(base + "?guide=reply&studio-test=e2e-m4-reply-roads");
  await page.getByLabel("每日路线").fill(JSON.stringify(doc));
  await button(page, "对比行程").click();
  await expect(page.getByRole("dialog")).toContainText("本机行程或版本标记已变化");
  await expect(button(page, "确认应用新版")).toHaveCount(0);
  await button(page, "关闭").click();
  await page.getByLabel("历史版本").click();
  await button(page, "恢复").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(button(page, "1 · 甲园")).toBeVisible();
  await expect(page.getByLabel("当天安排")).toContainText("21 分钟");
  expect(queries).toHaveLength(1);
});
test("draws saved demo paths, handles offline directions and drops the obsolete path on reorder", async ({
  page
}) => {
  let count = 0;
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.route("https://routing.openstreetmap.de/**", (r) => {
    count++;
    return r.abort();
  });
  await page.goto(base + "?demo=chengdu");
  await expect(page.locator(".road-leg")).toHaveCount(4);
  await expect(page.getByLabel("路网路线")).toContainText("4.6 km");
  expect(count).toBe(0);
  await button(page, "查看第 1 天").click();
  await button(page, "驾车").click();
  await expect(page.locator(".roads")).toContainText("未能获取");
  await expect(page.locator(".straight-leg")).toHaveCount(2);
  await button(page, "步行").click();
  await expect(page.locator(".road-leg")).toHaveCount(2);
  await button(page, "3 · 人民公园").click();
  await button(page, "上移").click();
  await expect(page.locator(".straight-leg")).toHaveCount(2);
  await expect(page.locator(".road-leg")).toHaveCount(0);
  await expect(page.locator(".roads")).toContainText("重新计算");
  expect(count).toBe(1);
});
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
test("pastes a reply, keeps unknown places, edits the actual route and copies only the requested outline", async ({
  page,
  context
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const external: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(base)) external.push(r.url());
  });
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.route("https://photon.komoot.io/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"features":[]}' })
  );
  await page.goto(base + "?guide=reply&studio-test=e2e-m4-reply");
  await page.getByLabel("出发日期").fill("2031-09-13");
  await page
    .getByLabel("每日路线")
    .fill(
      "标题：成都慢游\n城市：成都\n第1天：*杜甫草堂【私密备注甲】 → 我家附近的小店甲 → 人民公园\n第2天：春熙路 → 太古里\n备选：成都博物馆"
    );
  await button(page, "预览路线").click();
  await expect(page.getByRole("dialog")).toContainText("待定位 1 站");
  await expect(page.locator(".preview-pin")).toHaveCount(2);
  await page.getByRole("button", { name: /确认导入/ }).click();
  const world = page.getByLabel("全球路线地图");
  await expect(world).toBeVisible();
  await expect(page.getByText(/底图未载入/)).toBeVisible();
  await expect(page.locator(".straight-leg")).toHaveCount(0);
  await button(page, "我家附近的小店甲").click();
  await world.click({ position: { x: 143, y: 110 } });
  await button(page, "确认位置").click();
  await expect(page.locator(".straight-leg")).toHaveCount(2);
  await button(page, "3 · 人民公园").click();
  await button(page, "上移").click();
  await expect(button(page, "2 · 人民公园")).toHaveAttribute("aria-pressed", "true");
  await button(page, "交给 AI 继续改").click();
  await button(page, "复制行程和要求").click();
  const content = await page.evaluate(() => navigator.clipboard.readText());
  expect(content).toContain("*杜甫草堂 → 人民公园 → 我家附近的小店甲");
  expect(content).not.toContain("私密备注甲");
  expect(content).not.toContain("@WGS84(");
  await page.getByLabel("附上站点备注").check();
  await page.getByLabel("附上坐标").check();
  await button(page, "复制行程和要求").click();
  const full = await page.evaluate(() => navigator.clipboard.readText());
  expect(full).toContain("私密备注甲");
  expect(full).toContain("@WGS84(");
  await button(page, "粘贴新版路线").click();
  await expect(page.getByLabel("出发日期")).toHaveValue("2031-09-13");
  await page.getByLabel("每日路线").fill("城市：东京\n第1天：浅草寺 → 东京塔");
  await button(page, "预览路线").click();
  await expect(page.getByRole("dialog")).toContainText("替换当前行程");
  await button(page, "关闭").click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await expect(button(page, "2 · 人民公园")).toBeVisible();
  expect(external.length).toBeGreaterThan(0);
  expect(
    external.every(
      (url) =>
        url === "https://tiles.openfreemap.org/planet" ||
        url.startsWith("https://photon.komoot.io/api/")
    )
  ).toBe(true);
  expect(external.every((url) => !decodeURIComponent(url).includes("私密备注甲"))).toBe(true);
});

test("discloses the location sent to Photon and honors opt-out before a manual retry", async ({
  page
}) => {
  const queries: URL[] = [];
  await page.route("https://photon.komoot.io/**", (r) => {
    queries.push(new URL(r.request().url()));
    return r.fulfill({ json: { features: [] } });
  });
  await page.goto(base + "?guide=reply&studio-test=e2e-m4-lookup-notice");
  await page
    .getByLabel("每日路线")
    .fill("城市：厦门\n第1天：鼓浪屿 @WGS84(24.4475,118.0619) → 未收录的小店甲【私人备注】");
  const lookup = page.getByRole("checkbox", { name: /联网补全地名/ });
  await expect(lookup).toHaveAccessibleDescription(/Photon.*地名.*参考点坐标.*搜索范围/);
  await page.getByRole("checkbox", { name: "显示全球底图" }).uncheck();
  await expect(lookup).not.toBeChecked();
  await button(page, "预览路线").click();
  const retry = button(page, "联网补全待定位地点（OpenStreetMap）");
  await expect(retry).toHaveAccessibleDescription(/Photon.*参考点坐标/);
  expect(queries).toHaveLength(0);
  await retry.click();
  await expect(page.getByRole("dialog")).toContainText("未找到更多匹配地点");
  const params = queries[0]!.searchParams;
  expect(params.get("q")).toBe("未收录的小店甲");
  expect(params.get("lat")).toBe("24.4475");
  expect(params.get("lon")).toBe("118.0619");
  expect(params.has("bbox")).toBe(true);
  expect(queries.every((url) => !decodeURIComponent(url.search).includes("私人备注"))).toBe(true);
});

test("an existing AI conversation never includes material hidden in the text tab and can opt out of the tile layer", async ({
  page,
  context
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const external: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(base)) external.push(r.url());
  });
  await page.goto(base + "?guide=1&studio-test=e2e-m4-private-chat");
  await page.getByLabel("攻略原文").fill("不应出现的私人素材");
  await button(page, "已在 AI 里").click();
  await button(page, "复制整理要求").click();
  await expect(page.getByLabel("每日路线")).toBeVisible();
  const content = await page.evaluate(() => navigator.clipboard.readText());
  expect(content).not.toContain("不应出现的私人素材");
  expect(content).toContain("城市：");
  await button(page, "试试东京").click();
  await page.getByRole("checkbox", { name: "显示全球底图" }).uncheck();
  await button(page, "预览路线").click();
  await expect(page.getByRole("dialog")).toContainText("含坐标 7 处");
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(button(page, "打开全球地图")).toBeVisible();
  await expect(page.locator(".world-canvas")).toHaveCount(0);
  await button(page, "相对方位").click();
  await expect(page.locator(".geo-node")).toHaveCount(3);
  expect(external).toEqual([]);
});

test("centers on the supplied city without marking unmatched places as located", async ({
  page
}) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.route("https://photon.komoot.io/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"features":[]}' })
  );
  await page.goto(base + "?guide=reply&studio-test=e2e-m4-only-city");
  await page.getByLabel("每日路线").fill("城市：东京\n第1天：行程里的一家私房小店");
  await button(page, "预览路线").click();
  await expect(page.getByRole("dialog")).toContainText("待定位 1 站");
  await page.getByRole("button", { name: /确认导入/ }).click();
  const world = page.getByLabel("全球路线地图");
  await expect(world).toBeVisible();
  await expect(page.locator(".geo-node")).toHaveCount(0);
  await button(page, "交给 AI 继续改").click();
  const ask = page.getByRole("checkbox", { name: "请 AI 核对 1 处待定位地点" });
  await expect(ask).not.toBeChecked({ timeout: 2000 });
  await ask.check();
  await expect(page.getByLabel("复制内容预览")).toHaveValue(/待定位地点：行程里的一家私房小店/);
  await button(page, "关闭").click();
  await button(page, "行程里的一家私房小店").click();
  await world.click({ position: { x: 151, y: 113 } });
  await button(page, "确认位置").click();
  await expect(page.locator(".geo-node")).toHaveCount(1);
  await button(page, "交给 AI 继续改").click();
  await page.getByLabel("附上坐标").check();
  await expect(ask).toHaveCount(0);
  await expect(page.getByLabel("复制内容预览")).toHaveValue(/@WGS84\(35\.\d+,139\./);
});

test("adds a searched place outside Hangzhou with its matching location", async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
  await page.route("https://photon.komoot.io/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"features":[]}' })
  );
  await page.goto(base + "?demo=tokyo");
  await button(page, "查看第 1 天").click();
  await button(page, "添加地点").click();
  await page.getByLabel("地点名称").fill("东京塔");
  await page.locator(".places-found button").first().click();
  const panel = page.getByRole("dialog");
  await expect(panel).toContainText("139.745");
  await expect(panel).not.toContainText("杭州西湖");
  await button(page, "加入路线").click();
  await expect(page.locator(".direct-km")).toContainText("4/4");
});

test("unavailable name data keeps the outline usable and preserves supplied coordinates", async ({
  page
}) => {
  await page.route("**/assets/world-places-*.bin", (r) => r.abort());
  await page.goto(base + "?guide=reply&studio-test=e2e-m4-index-failure");
  await page
    .getByLabel("每日路线")
    .fill("城市：巴黎\n第1天：卢浮宫 → 埃菲尔铁塔 @WGS84(48.8583,2.2945)");
  await page.getByRole("checkbox", { name: "显示全球底图" }).uncheck();
  await button(page, "预览路线").click();
  await expect(page.getByRole("alert")).toContainText("地名库未能载入");
  await expect(page.getByRole("dialog")).toContainText("含坐标 1 处");
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(page.locator(".stop-main")).toHaveCount(2);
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
