import { expect, test } from "@playwright/test";

test("opens local Studio with unified AI entry and secondary start paths", async ({ page }) => {
  await page.goto("/?studio-test=e2e-m4-smoke");

  await expect(page.getByText("SlothTrip Studio")).toBeVisible();
  await expect(page.getByText(/TripSpec 1.1.0/)).toBeVisible();
  for (const name of [/整理我的攻略/, /粘贴 AI 回复/, /打开示例/, /导入已有行程/])
    await expect(page.getByRole("button", { name })).toBeVisible();
  await expect(page.getByRole("button", { name: /和 AI 一起规划/ })).toHaveCount(0);
});

test("restores an M3 workspace after a browser refresh", async ({ page }) => {
  const databaseName = `e2e-m3-refresh-${Date.now()}`;
  await page.goto(`/?m3-persistence-probe=${databaseName}`);
  await expect(page.getByTestId("m3-persistence-probe")).toHaveText("saved M3 Refresh Probe");

  await page.reload();

  await expect(page.getByTestId("m3-persistence-probe")).toHaveText("restored M3 Refresh Probe");
});
