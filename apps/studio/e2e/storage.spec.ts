import { test, expect } from "@playwright/test";

test("reports a rejected IndexedDB write and retries the latest edit", async ({ page }) => {
  await page.goto("/?studio-test=e2e-m4-save-error");
  await page.getByText("打开示例行程").click();
  await page.getByText(/确认导入/).click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "workspaces") {
        IDBObjectStore.prototype.put = original;
        throw new Error("single simulated storage operation failure");
      }
      return original.apply(this, args);
    };
  });
  await page.getByLabel("当天安排").getByText("古龙峡漂流", { exact: true }).click();
  await page.getByLabel("项目名称").fill("保留最新输入");
  await expect(page.getByText(/保存失败/)).toBeVisible();
  await expect(page.getByText("已保存到本机")).toHaveCount(0);
  await expect(page.getByLabel("项目名称")).toHaveValue("保留最新输入");
  await page.getByText("重试").click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("当天安排").getByText("保留最新输入")).toBeVisible();
  await expect(page.getByLabel("路线图").getByText("保留最新输入")).toBeVisible();
});
test("a browser with IndexedDB disabled never claims durable storage", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  await page.goto("/?studio-test=e2e-m4-memory");
  await page.getByText("打开示例行程").click();
  await page.getByText(/确认导入/).click();
  await page.getByLabel("当天安排").getByText("古龙峡漂流", { exact: true }).click();
  await page.getByLabel("项目名称").fill("本次临时编辑");
  await expect(page.getByText(/刷新会丢失/)).toBeVisible();
  await expect(page.getByText("仅本次有效")).toBeVisible();
  await expect(page.getByText("已保存到本机")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("打开示例行程")).toBeVisible();
});
