import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { PREFERENCES, PROFILE } from "../../test/fixtures";
import { ProfilePage } from "./ProfilePage";

// The API layer is mocked; no network, no Supabase.
vi.mock("../../lib/api");
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, signOut: vi.fn() }),
}));
const mocked = vi.mocked(api);

beforeEach(() => {
  mocked.fetchPreferences.mockResolvedValue(PREFERENCES);
  mocked.updatePreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.fetchGoals.mockResolvedValue(null);
  mocked.fetchMealLogs.mockResolvedValue([]);
  mocked.fetchProfile.mockResolvedValue(PROFILE);
  mocked.updateProfile.mockResolvedValue(PROFILE);
});

const renderProfile = async () => {
  render(<ProfilePage profile={PROFILE} onNavigate={vi.fn()} onProfileChanged={vi.fn()} />);
  await screen.findByRole("group", { name: "Meal reminders" });
};
const time = (slot: string) => screen.getByLabelText(slot) as HTMLInputElement;
const day = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const save = () => userEvent.click(screen.getByRole("button", { name: "Save preferences" }));

describe("Profile: meal reminders and budget alerts", () => {
  it("explains budget alerts as tracked estimates, and that reminders only show while the app is open", async () => {
    await renderProfile();
    expect(screen.getByText(/not your Cal Poly account/)).toBeTruthy();
    expect(screen.getByText(/while the app is open\. They aren't sent when it's closed\./)).toBeTruthy();
  });

  it("saves the chosen times and days (days in week order)", async () => {
    await renderProfile();
    fireEvent.change(time("Lunch"), { target: { value: "12:30" } });
    fireEvent.change(time("Dinner"), { target: { value: "18:00" } });
    await day("Wed");
    await day("Mon");
    expect(screen.getByRole("button", { name: "Mon" }).getAttribute("aria-pressed")).toBe("true");
    await save();
    await waitFor(() =>
      expect(mocked.updatePreferences).toHaveBeenCalledWith(
        expect.objectContaining({
          meal_reminder_days: ["mon", "wed"],
          breakfast_reminder: null,
          lunch_reminder: "12:30",
          dinner_reminder: "18:00",
        }),
      ),
    );
  });

  it("turns a reminder off when its time is cleared", async () => {
    mocked.fetchPreferences.mockResolvedValue({ ...PREFERENCES, meal_reminder_days: ["fri"], lunch_reminder: "12:00" });
    await renderProfile();
    expect(time("Lunch").value).toBe("12:00");
    fireEvent.change(time("Lunch"), { target: { value: "" } });
    await save();
    await waitFor(() =>
      expect(mocked.updatePreferences).toHaveBeenCalledWith(expect.objectContaining({ lunch_reminder: null })),
    );
  });

  it("won't save times with no days, or times out of meal order", async () => {
    await renderProfile();
    fireEvent.change(time("Lunch"), { target: { value: "12:30" } });
    await save();
    expect((await screen.findByRole("alert")).textContent).toBe("Choose at least one day for your meal reminders.");
    await day("Tue");
    fireEvent.change(time("Breakfast"), { target: { value: "13:00" } });
    await save();
    expect((await screen.findByRole("alert")).textContent).toBe("Reminder times must go breakfast, then lunch, then dinner.");
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });
});
