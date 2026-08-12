import { expect, test } from "@playwright/test";

test("shows the M3 Studio shell", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "SlothTrip Studio" })).toBeVisible();
  await expect(page.getByText("TripSpec 1.1.0")).toBeVisible();
  await expect(
    page.getByText("Local persistence complete; M4 visual workbench next")
  ).toBeVisible();
});

test("restores an M3 workspace after a browser refresh", async ({ page }) => {
  const databaseName = `e2e-m3-refresh-${Date.now()}`;
  await page.goto(`/?m3-persistence-probe=${databaseName}`);
  await expect(page.getByTestId("m3-persistence-probe")).toHaveText("saved M3 Refresh Probe");

  await page.reload();

  await expect(page.getByTestId("m3-persistence-probe")).toHaveText("restored M3 Refresh Probe");
});
