import { test, expect, type Page } from "@playwright/test";

async function openPlan(page: Page) {
  await page.goto("/?studio-test=e2e-m4-plan");
  await page.getByText("打开示例行程").click();
  await page.getByText(/确认导入/).click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
}
test("arranges with the pointer, day targets and keyboard alternatives", async ({ page }) => {
  await openPlan(page);
  const first = page.locator(".stop-main").first();
  await expect(first).toContainText("抵达清远站");
  const grip = page.getByLabel("拖动 抵达清远站");
  const from = (await grip.boundingBox())!;
  const to = (await page
    .getByLabel("当天安排")
    .getByText("古龙峡漂流", { exact: true })
    .boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, to.y + 10, { steps: 22 });
  await page.mouse.up();
  await expect(first).toContainText("古龙峡漂流");
  await page.keyboard.press("Control+z");
  await expect(first).toContainText("抵达清远站");
  await page.keyboard.press("Control+Shift+z");
  await expect(first).toContainText("古龙峡漂流");
  await page.getByRole("button", { name: "上移", exact: true }).click();
  await expect(first).toContainText("抵达清远站");
  await page.getByLabel("移至其他日期").selectOption({ index: 1 });
  await expect(page.getByRole("heading", { name: /刺激项目二选一/ })).toBeVisible();
  await expect(page.locator(".stop-main").last()).toContainText("抵达清远站");
});
test("drags from the keyboard and drops on another day by pointer", async ({ page }) => {
  await openPlan(page);
  const grip = page.getByLabel("拖动 抵达清远站");
  await grip.focus();
  await page.keyboard.press("Space");
  await expect(page.locator(".dragging").first()).toContainText("抵达清远站");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".over")).toContainText("古龙峡漂流");
  await page.keyboard.press("Space");
  await expect(grip).toHaveCount(1);
  await expect(page.locator(".stop-main").nth(1)).toContainText("抵达清远站");
  const a = (await grip.boundingBox())!;
  const b = (await page.getByText("第 2 天", { exact: true }).boundingBox())!;
  await page.mouse.move(a.x + 10, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 5, b.y + 4, { steps: 24 });
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: /刺激项目二选一/ })).toBeVisible();
  await expect(page.locator(".stop-main").last()).toContainText("抵达清远站");
});
test("shares date and item between the timeline and the local place list", async ({ page }) => {
  await openPlan(page);
  await page.getByLabel("当天安排").getByText("古龙峡漂流", { exact: true }).click();
  const places = page.getByRole("button", { name: "地图", exact: true });
  const timeline = page.getByRole("button", { name: "日程", exact: true });
  await places.click();
  await expect(
    page.getByLabel("当天地点").getByRole("button", { name: /^02 古龙峡.*古龙峡漂流/ })
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("项目名称")).toHaveValue("古龙峡漂流");
  await timeline.click();
  await expect(page.getByRole("button", { name: /^古龙峡漂流/ })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await page.getByLabel("收起详情").click();
  for (const width of [320, 360, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    for (const mode of [places, timeline]) {
      await mode.click();
      await expect(mode).toHaveAttribute("aria-pressed", "true");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }
});
test("edits, schedules, undoes, saves and restores", async ({ page }) => {
  await openPlan(page);
  await page.getByText("第 2 天", { exact: true }).click();
  await page.getByRole("button", { name: "加入第 2 天" }).click();
  await expect(page.getByLabel("项目名称")).toHaveValue("黄腾峡漂流");
  await page.getByText("退回备选行程").click();
  await page.getByText("确认退回").click();
  await expect(page.getByRole("button", { name: "加入第 2 天" })).toBeVisible();
  await page.getByLabel("撤销", { exact: true }).click();
  await expect(page.locator(".stop-main").last()).toContainText("黄腾峡漂流");
  await page.getByText("第 1 天", { exact: true }).click();
  await page.getByText("编辑预算").click();
  await page.getByLabel(/目标预算/).fill("1800");
  await page.getByText("更新预算").click();
  await page.getByLabel("当天安排").getByText("古龙峡漂流", { exact: true }).click();
  await page.getByLabel("预约状态").selectOption("booked");
  await page.getByLabel("撤销", { exact: true }).click();
  await expect(page.getByLabel("预约状态")).toHaveValue("to_book");
  await page.getByLabel("重做", { exact: true }).click();
  await expect(page.getByLabel("预约状态")).toHaveValue("booked");
  await page.getByLabel("项目名称").fill("古龙峡漂流与徒步");
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await expect(
    page.getByLabel("当天安排").getByText("古龙峡漂流与徒步", { exact: true })
  ).toBeVisible();
  await expect(page.getByText(/1,800/)).toBeVisible();
  await expect(page.getByLabel("撤销", { exact: true })).toBeDisabled();
  await page.getByText("第 2 天", { exact: true }).click();
  await expect(page.locator(".stop-main").last()).toContainText("黄腾峡漂流");
});
test("opens a mobile inspector and persists long Chinese text without horizontal overflow", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page);
  await page.getByLabel("当天安排").getByText("古龙峡漂流", { exact: true }).click();
  const title = "上午在古龙峡漂流，记得带上换洗衣物并提前联系同行的朋友".repeat(3);
  await page.getByLabel("项目名称").fill(title);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("当天安排").getByText(title, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
