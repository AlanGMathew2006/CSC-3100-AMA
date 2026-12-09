import { screen } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

// Moving through the step-by-step onboarding in tests.
type User = ReturnType<typeof userEvent.setup> | typeof userEvent;

export const startOnboarding = (user: User) => user.click(screen.getByRole("button", { name: "Set up my plan" }));

export const nextStep = (user: User) => user.click(screen.getByRole("button", { name: "Next" }));

// Presses Next until the step with this heading shows; fails instead of looping if a step blocks.
export async function advanceTo(user: User, title: string) {
  for (let presses = 0; presses < 6; presses += 1) {
    if (screen.queryByRole("heading", { name: title })) return;
    await nextStep(user);
  }
  if (!screen.queryByRole("heading", { name: title })) throw new Error(`Onboarding never reached "${title}"`);
}

// Balance on step 1, the daily target on step 2; leaves the student on the Nutrition step.
export async function enterMoney(user: User, balance: string, target: string) {
  await user.type(screen.getByLabelText(/Dining Dollar Balance/), balance);
  await nextStep(user);
  await user.type(screen.getByLabelText(/Daily Spending Target/), target);
  await nextStep(user);
}

export async function finishOnboarding(user: User) {
  await advanceTo(user, "Review your plan");
  await user.click(screen.getByRole("button", { name: "See my recommendations" }));
}
