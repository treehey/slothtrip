import { expect, test } from "@playwright/test";

test("opens local Studio with three entry paths", async ({ page }) => {
  await page.goto("/?studio-test=e2e-m4-smoke");

  await expect(page.getByText("SlothTrip Studio")).toBeVisible();
  await expect(page.getByText(/TripSpec 1.1.0/)).toBeVisible();
  for (const name of [/打开示例/, /和 AI 一起规划/, /导入已有行程/])
    await expect(page.getByRole("button", { name })).toBeVisible();
});

test("restores an M3 workspace after a browser refresh", async ({ page }) => {
  const databaseName = `e2e-m3-refresh-${Date.now()}`;
  await page.goto(`/?m3-persistence-probe=${databaseName}`);
  await expect(page.getByTestId("m3-persistence-probe")).toHaveText("saved M3 Refresh Probe");

  await page.reload();

  await expect(page.getByTestId("m3-persistence-probe")).toHaveText("restored M3 Refresh Probe");
});
