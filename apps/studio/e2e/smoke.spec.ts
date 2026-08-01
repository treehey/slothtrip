import { expect, test } from "@playwright/test";

test("shows the M0 Studio shell", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "SlothTrip Studio" })).toBeVisible();
  await expect(page.getByText("TripSpec 1.1.0")).toBeVisible();
});
