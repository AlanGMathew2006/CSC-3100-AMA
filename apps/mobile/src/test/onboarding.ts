import { fireEvent, screen } from "@testing-library/react-native";

// Moving through the step-by-step onboarding in tests (src/test/onboarding.ts on the web).

export const startOnboarding = () => fireEvent.press(screen.getByRole("button", { name: "Set up my plan" }));

export const nextStep = () => fireEvent.press(screen.getByRole("button", { name: "Next" }));

// Presses Next until the step with this heading shows; fails instead of looping if a step blocks.
export async function advanceTo(title: string) {
  for (let presses = 0; presses < 6; presses += 1) {
    if (screen.queryByRole("header", { name: title })) return;
    await nextStep();
  }
  if (!screen.queryByRole("header", { name: title })) throw new Error(`Onboarding never reached "${title}"`);
}

// Balance on step 1, the daily target on step 2; leaves the student on the Nutrition step.
export async function enterMoney(balance: string, target: string) {
  await fireEvent.changeText(screen.getByLabelText("Dining Dollar Balance"), balance);
  await nextStep();
  await fireEvent.changeText(screen.getByLabelText("Daily Spending Target"), target);
  await nextStep();
}

export async function finishOnboarding() {
  await advanceTo("Review your plan");
  await fireEvent.press(screen.getByRole("button", { name: "See my recommendations" }));
}
