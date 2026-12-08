// Step-by-step onboarding with a stubbed API (MOCK data, see stubs.ts): a signed-in student who
// hasn't set a plan goes through every step and lands on the dashboard.
import { expect, test } from "@playwright/test";
import { stubBackend } from "./stubs";

test("onboarding steps through to the dashboard and saves the plan once", async ({ page }) => {
  const backend = await stubBackend(page, { onboarded: false });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Welcome to PolyProvision" })).toBeVisible();
  await page.getByRole("button", { name: "Set up my plan" }).click();

  await expect(page.getByText("Step 1 of 6")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your Dining Dollars" })).toBeFocused();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a number of 0 or more in every field.");
  await page.getByLabel(/Dining Dollar Balance/).fill("400");
  await page.getByLabel(/Dining Dollar Balance/).press("Enter");

  await expect(page.getByRole("heading", { name: "Daily spending" })).toBeFocused();
  await page.getByLabel(/Daily Spending Target/).fill("25");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("heading", { name: "Nutrition" })).toBeVisible();
  await page.screenshot({ path: `test-results/screenshots/${test.info().project.name}-onboarding-nutrition.png` });
  await page.getByRole("button", { name: "High protein" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Food to avoid").fill("mushroom");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByRole("heading", { name: "Review your plan" })).toBeVisible();
  await expect(page.getByText("Balance: $400.00")).toBeVisible();
  await expect(page.getByText("mushroom")).toBeVisible();
  await page.screenshot({ path: `test-results/screenshots/${test.info().project.name}-onboarding-review.png`, fullPage: true });
  await page.getByRole("button", { name: "See my recommendations" }).click();

  await expect(page.getByRole("heading", { name: "What should I eat next?" })).toBeVisible();
  expect(backend.onboarding).toHaveLength(1);
  expect(backend.onboarding[0]).toMatchObject({
    dining_dollars_balance: 400,
    daily_spending_target: 25,
    nutrition_priorities: ["High protein"],
  });
});
