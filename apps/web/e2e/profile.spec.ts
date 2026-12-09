// Profile as a list of sections with a stubbed API (MOCK data, see stubs.ts): each section opens
// on its own, saves only its fields and returns to the list with a message.
import { expect, test } from "@playwright/test";
import { stubBackend } from "./stubs";

test("Profile lists its sections; Dining Dollars saves just the edited target", async ({ page }) => {
  const backend = await stubBackend(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Profile" }).click();

  const dollars = page.getByRole("button", { name: /^Dining Dollars/ });
  await expect(dollars).toContainText("$412.50 left, $25.00/day");
  await expect(page.getByRole("button", { name: /^Nutrition targets/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screenshots/${test.info().project.name}-profile-list.png`, fullPage: true });

  await dollars.click();
  await expect(page.getByRole("heading", { level: 1, name: "Dining Dollars" })).toBeFocused();
  await page.getByLabel(/^Daily Target/).fill("30");
  await page.screenshot({ path: `test-results/screenshots/${test.info().project.name}-profile-dollars.png`, fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByText("Dining Dollars saved.")).toBeVisible();
  await expect(dollars).toContainText("$412.50 left, $30.00/day");
  expect(backend.profileUpdates).toEqual([{ daily_spending_target: 30 }]);
});
