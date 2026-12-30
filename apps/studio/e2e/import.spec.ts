import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const sample = JSON.parse(readFileSync("examples/qingyuan-3d2n.v1.1.0.sample.json", "utf8"));

test("guides scratch route planning, advanced JSON prompts and keeps a paste isolated until confirmation", async ({
  page,
  context
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?studio-test=e2e-m4-import");

  await page.getByRole("button", { name: /整理我的攻略/ }).click();
  await page.getByLabel("攻略原文").fill("不应带入从零商量的私密草稿");
  await page.getByRole("button", { name: "从零商量", exact: true }).click();
  await page.getByRole("button", { name: "复制商讨提示词" }).click();
  await expect(page.getByRole("button", { name: "已复制商讨提示词" })).toBeVisible();
  const discuss = await page.evaluate(() => navigator.clipboard.readText());
  expect(discuss).toContain("不要生成 JSON");
  expect(discuss).not.toContain("私密草稿");
  await page.getByRole("button", { name: "方案已定，复制整理要求" }).click();
  await expect(page.getByLabel("每日路线")).toBeVisible();
  const outlinePrompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(outlinePrompt).toContain("城市：");
  expect(outlinePrompt).not.toContain("私密草稿");
  await page.getByLabel("关闭").click();

  await page.getByRole("button", { name: /导入已有行程/ }).click();
  await page.getByText(/用 AI 生成完整 TripSpec JSON/).click();
  await page.getByText("复制商讨提示词").click();
  await expect(page.getByText("已复制")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("不要生成 JSON");
  await page.getByText(/方案已定/).click();
  await expect(page.getByText(/回到同一个 AI 对话/)).toBeVisible();
  await page.getByText("复制生成指令").click();
  await expect(page.getByText("已复制")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("1.1.0");
  const input = page.getByLabel("或粘贴完整内容");
  await input.fill("资料\n```json\n{}\n```");
  await page.getByText("预览行程").click();
  await expect(page.getByText("暂时无法导入")).toBeVisible();
  await expect(page.getByRole("button", { name: /确认导入/ })).toHaveCount(0);
  await page.getByText("重新选择").click();
  await page.getByLabel("或粘贴完整内容").fill("```json\n" + JSON.stringify(sample) + "\n```");
  await page.getByText("预览行程").click();
  await expect(page.getByText(sample.trip.title)).toBeVisible();
  await expect(page.getByText("接受修复并导入")).toBeVisible();
  await page.reload();
  await expect(page.getByText("打开示例行程")).toBeVisible();
});
