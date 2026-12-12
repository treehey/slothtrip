import { test, expect, type Page } from "@playwright/test";

const outline =
  "标题：湖畔周末\n第1天（看风景）：*公园【想看日落】 → 画廊 → 码头\n第2天：留白\n备选：茶馆【雨天去】";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("keeps hidden text out of screenshot instructions and appends a free day with undo", async ({
  page,
  context
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?studio-test=e2e-m4-pictures");
  await button(page, "整理我的攻略").click();
  await page.getByLabel("攻略原文").fill("不要带进截图模式的私密笔记");
  await button(page, "攻略截图").click();
  await button(page, "复制截图整理要求").click();
  await expect(page.getByLabel("每日路线")).toBeVisible();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("攻略截图");
  expect(prompt).not.toContain("私密笔记");
  await page.getByLabel("出发日期").fill("2027-12-31");
  await page.getByLabel("每日路线").fill("第1天：船码头");
  await button(page, "预览路线").click();
  await page.getByRole("button", { name: /确认导入/ }).click();
  await button(page, "加一天").click();
  await expect(page.getByText(/DAY 02/)).toContainText("2028-01-01");
  await button(page, "撤销").click();
  await expect(page.getByText(/DAY 01/)).toContainText("2027-12-31");
  await expect(page.getByText("第 2 天", { exact: true })).toHaveCount(0);
  await button(page, "重做").click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await page.getByRole("navigation").getByText("第 2 天").click();
  await button(page, "添加地点").click();
  await page.getByLabel("地点名称").fill("茶楼");
  await button(page, "加入路线").click();
  await expect(button(page, "第 1 站 茶楼")).toBeVisible();
});
async function enter(page: Page, lines: string) {
  await button(page, "整理我的攻略").click();
  await button(page, "直接写或粘贴路线").click();
  await page.getByLabel("每日路线").fill(lines);
  await button(page, "预览路线").click();
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
}

test("turns private notes into a prompt and previews an editable response without sending anything", async ({
  page,
  context
}) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1:4173/")) external.push(request.url());
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?studio-test=e2e-m4-guidebook");
  await button(page, "整理我的攻略").click();
  await page.getByLabel("攻略原文").fill("私人素材甲，周末去公园看日落。");
  await page.getByLabel(/天数和偏好/).fill("两天，不赶路");
  await button(page, "复制攻略和整理要求").click();
  await expect(page.getByLabel("每日路线")).toBeVisible();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("私人素材甲");
  expect(prompt).toContain("两天，不赶路");
  expect(prompt).toContain("不编造");
  await page.getByLabel("每日路线").fill("第2天：过早");
  await button(page, "预览路线").click();
  await expect(page.getByRole("alert")).toContainText("连续排列");
  await page.getByLabel("每日路线").fill(outline);
  await page.getByLabel("出发日期").fill("2027-01-01");
  await button(page, "预览路线").click();
  await expect(page.getByRole("dialog")).toContainText("公园 → 画廊 → 码头");
  await button(page, "返回修改").click();
  await expect(page.getByLabel("每日路线")).toHaveValue(outline);
  await button(page, "返回攻略").click();
  await expect(page.getByLabel("攻略原文")).toHaveValue(/私人素材甲/);
  await button(page, "直接写或粘贴路线").click();
  await button(page, "预览路线").click();
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(page.getByRole("heading", { name: "湖畔周末" })).toBeVisible();
  await button(page, "全程一览").click();
  await expect(page.getByLabel("路线图")).toContainText("★ 公园 → 画廊 → 码头");
  await page
    .getByLabel("路线图")
    .getByRole("button", { name: /第 2 天/ })
    .click();
  await expect(page.getByText(/DAY 02/)).toContainText("2027-01-02");
  await button(page, "加入第 2 天").click();
  await expect(page.getByLabel("项目名称")).toHaveValue("茶馆");
  await button(page, "导出 JSON").click();
  const pending = page.waitForEvent("download");
  await button(page, "下载 JSON").click();
  const download = await pending;
  const body = Buffer.concat(await (await download.createReadStream()).toArray());
  expect(body.toString("utf8")).not.toContain("私人素材甲");
  const doc = JSON.parse(body.toString("utf8"));
  expect(doc.days[0].items[0]).toMatchObject({
    title: "公园",
    priority: "must",
    notes: "想看日落"
  });
  expect(doc.days[1].items[0]).toMatchObject({ title: "茶馆", notes: "雨天去" });
  await button(page, "导入").click();
  await page
    .getByLabel("选择行程文件")
    .setInputFiles({ name: "actual.json", mimeType: "application/json", buffer: body });
  await page.getByRole("button", { name: /确认导入/ }).click();
  await expect(button(page, "第 1 站 公园")).toBeVisible();
  expect(external).toEqual([]);
});

test("clicks and drags route markers, swaps candidates, inserts stops and restores the same order", async ({
  page
}) => {
  await page.goto("/?studio-test=e2e-m4-nodes");
  await enter(page, outline);
  const route = page.getByLabel("路线图");
  await button(page, "第 1 站 公园").click();
  await expect(page.getByRole("textbox", { name: "备注", exact: true })).toHaveValue("想看日落");
  await expect(page.locator(".stop-main").first()).toHaveAttribute("aria-pressed", "true");
  await button(page, "收起详情").click();
  const from = (await route.locator(".route-dot").first().boundingBox())!;
  const to = (await route.locator(".route-dot").last().boundingBox())!;
  await page.mouse.move(from.x + 16, from.y + 16);
  await page.mouse.down();
  await page.mouse.move(to.x + 16, to.y + 16, { steps: 24 });
  await page.mouse.up();
  await expect(page.locator(".stop-main").last()).toContainText("公园");
  // dnd-kit uses aria-pressed for dragging. The selected route step stays current after drop.
  await expect(route.locator("[data-dnd-dragging]")).toHaveCount(0);
  await expect(button(page, "第 3 站 公园")).toHaveAttribute("aria-current", "step");
  await expect(page.locator(".stop-main").last()).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("项目名称")).toHaveValue("公园");
  await button(page, "用备选替换").click();
  await page.getByLabel("换成哪个地方").selectOption({ index: 1 });
  await button(page, "确认替换").click();
  await expect(button(page, "第 3 站 茶馆")).toBeVisible();
  await button(page, "撤销").click();
  await expect(button(page, "第 3 站 公园")).toBeVisible();
  await button(page, "第 1 站 画廊").click();
  await button(page, "添加地点").click();
  await page.getByLabel("地点名称").fill("老邮局");
  await button(page, "加入路线").click();
  await expect(button(page, "第 2 站 老邮局")).toBeVisible();
  await button(page, "标为必去").click();
  await button(page, "添加地点").click();
  await page.getByLabel("地点名称").fill("小吃街");
  await button(page, "先放备选").click();
  await expect(page.getByText("小吃街")).toBeVisible();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await expect(page.locator(".stop-main").nth(1)).toContainText("必去");
  await expect(button(page, "第 2 站 老邮局")).toBeVisible();
  await expect(page.getByText("小吃街")).toBeVisible();
  await button(page, "整理新攻略").click();
  await button(page, "直接写或粘贴路线").click();
  await page.getByLabel("每日路线").fill("第1天：新景点");
  await button(page, "预览路线").click();
  await expect(page.getByRole("dialog")).toContainText("替换当前行程");
  await button(page, "关闭").click();
  await expect(button(page, "第 2 站 老邮局")).toBeVisible();
});

test("projects only comparable points and updates after entering coordinates", async ({ page }) => {
  await page.goto("/?studio-test=e2e-m4-coordinates");
  await enter(page, "第1天：甲 @WGS84(30,120) → 乙 → 丙 @WGS84(30.1,120.3) → 丁 @GCJ02(30,120)");
  await button(page, "相对方位").click();
  await expect(page.locator(".geo-node")).toHaveCount(2);
  await expect(page.locator(".route-trace g")).toHaveCount(0);
  await button(page, "2 · 乙（未绘制）").click();
  await page.getByText("补充坐标（可选）").click();
  await page.getByLabel("纬度").fill("120");
  await page.getByLabel("经度").fill("120.28");
  await button(page, "确认地点和坐标").click();
  await expect(page.getByRole("alert")).toContainText("纬度");
  await page.getByLabel("纬度").fill("30.03");
  await button(page, "确认地点和坐标").click();
  await expect(page.locator(".geo-node")).toHaveCount(3);
  await expect(page.locator(".route-trace g")).toHaveCount(2);
  await button(page, "撤销").click();
  await expect(page.locator(".geo-node")).toHaveCount(2);
});

test("works on narrow screens with a long note, unavailable clipboard and no external AI", async ({
  page
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined })
  );
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/?studio-test=e2e-m4-outline-mobile");
  await button(page, "整理我的攻略").click();
  await page.getByLabel("攻略原文").fill("我收藏的小店");
  await button(page, "复制攻略和整理要求").click();
  await expect(page.getByRole("alert")).toContainText("手动复制");
  await button(page, "直接写或粘贴路线").click();
  const name = "去美术馆前到朋友推荐的手冲咖啡店".repeat(4);
  await page.getByLabel("每日路线").fill(`第1天：${name} → 小巷 → 夜市 → 河边 → 晚餐\n第2天：逛展`);
  await button(page, "预览路线").click();
  await page.getByRole("button", { name: /确认导入/ }).click();
  await button(page, "第 1 站 " + name).click();
  await expect(page.getByLabel("项目名称")).toHaveValue(name);
  await button(page, "下移").click();
  await page.keyboard.press("Escape");
  await expect(button(page, "第 2 站 " + name)).toBeVisible();
  for (const width of [320, 360, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await button(page, "全程一览").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await button(page, "游览顺序").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});
