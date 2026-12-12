import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const sample = JSON.parse(readFileSync("examples/qingyuan-3d2n.v1.1.0.sample.json", "utf8"));

test("guides both prompt steps and keeps a paste isolated until confirmation", async ({
  page,
  context
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?studio-test=e2e-m4-import");
  await page.getByRole("button", { name: /和 AI 一起规划/ }).click();
  await page.getByText("复制商讨提示词").click();
  await expect(page.getByText("已复制")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("不要生成 JSON");
  await page.getByText(/方案已定/).click();
  await expect(page.getByText(/回到同一个 AI 对话/)).toBeVisible();
  await page.getByText("复制生成指令").click();
  await expect(page.getByText("已复制")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("1.1.0");
  await page.getByText("导入生成结果").click();
  const input = page.getByRole("textbox");
  await input.fill("资料\n```json\n{}\n```");
  await page.getByText("预览行程").click();
  await expect(page.getByText("暂时无法导入")).toBeVisible();
  await expect(page.getByRole("button", { name: /确认导入/ })).toHaveCount(0);
  await page.getByText("重新选择").click();
  await input.fill("```json\n" + JSON.stringify(sample) + "\n```");
  await page.getByText("预览行程").click();
  await expect(page.getByText(sample.trip.title)).toBeVisible();
  await expect(page.getByText("接受修复并导入")).toBeVisible();
  await page.reload();
  await expect(page.getByText("打开示例行程")).toBeVisible();
});
