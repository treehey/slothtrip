import { test, expect } from "@playwright/test";
test("validates the edited trip, downloads real JSON, reimports and restores a snapshot", async ({
  page
}) => {
  await page.goto("/?studio-test=e2e-m4-roundtrip");
  await page.getByText("打开示例行程").click();
  await page.getByText(/确认导入/).click();
  await page.getByText("第 2 天", { exact: true }).click();
  await page.getByRole("button", { name: "加入第 2 天" }).click();
  await page.getByLabel("上移", { exact: true }).click();
  await page.getByLabel("移至其他日期").selectOption({ index: 2 });
  await page.getByLabel("预约状态").selectOption("booked");
  await page.getByLabel("项目名称").fill("黄腾峡 · 下午场");
  await page.getByText("添加项目来源").click();
  await page.getByLabel("来源名称").fill("同行者建议");
  await page.getByText("保存来源").click();
  await expect(page.getByText("添加项目来源")).toBeVisible();
  await page.getByLabel("收起详情").click();
  await page.getByText("编辑预算").click();
  await page.getByLabel(/目标预算/).fill("1780");
  await page.getByText("更新预算").click();
  await page.getByRole("button", { name: "导出 JSON" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/5 项会影响导出/)).toBeVisible();
  for (let i = 5; i > 0; i--) {
    const buttons = dialog.getByRole("button", { name: "确认地点" });
    await expect(buttons).toHaveCount(i);
    await buttons.first().click();
  }
  await expect(dialog.getByText(/没有阻止导出/)).toBeVisible();
  const file = page.waitForEvent("download");
  await dialog.getByText("下载 JSON").click();
  const download = await file;
  const buffer = await (await download.createReadStream()).toArray();
  const body = Buffer.concat(buffer);
  const result = JSON.parse(body.toString("utf8"));
  expect(result.revision).toBe(2);
  expect(result.trip.budget_target.amount).toBe(1780);
  expect(result.days[2].items.at(-1)).toMatchObject({
    title: "黄腾峡 · 下午场",
    booking: { status: "booked" },
    sources: [{ title: "同行者建议" }]
  });
  expect(result.candidate_items[0].state).toBe("scheduled");
  await page.getByLabel("当天安排").getByText("黄腾峡 · 下午场", { exact: true }).click();
  await page.getByLabel("项目名称").fill("先留在历史里");
  await page.getByRole("button", { name: "导入", exact: true }).click();
  await page
    .getByLabel("选择行程文件")
    .setInputFiles({ name: "roundtrip.json", mimeType: "application/json", buffer: body });
  await expect(page.getByText(/0 项需修正/)).toBeVisible();
  await page.getByText(/确认导入/).click();
  // The previous trip can report a successful save while the import is still committing.
  await expect(dialog).toBeHidden();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await page.getByText("第 3 天", { exact: true }).click();
  await expect(
    page.getByLabel("当天安排").getByText("黄腾峡 · 下午场", { exact: true })
  ).toBeVisible();
  await page.getByLabel("历史版本").click();
  await page.getByRole("button", { name: "恢复", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByText("第 3 天", { exact: true }).click();
  await expect(
    page.getByLabel("当天安排").getByText("先留在历史里", { exact: true })
  ).toBeVisible();
});
