import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { api } from "../lib/api";
import { PREFERENCES, PROFILE } from "../test/fixtures";
import { ThemeProvider } from "../theme";
import { ProfileScreen } from "./ProfileScreen";

// The API layer is mocked; no network, no Supabase.
jest.mock("../lib/api", () => ({
  api: {
    fetchPreferences: jest.fn(),
    fetchProfile: jest.fn(),
    fetchGoals: jest.fn(),
    fetchMealLogs: jest.fn(),
    saveGoals: jest.fn(),
    updatePreferences: jest.fn(),
    updateProfile: jest.fn(),
  },
}));
jest.mock("../auth/AuthProvider", () => ({
  useAuth: () => ({ user: { email: "student@example.com", user_metadata: {} }, signOut: jest.fn() }),
}));
const mocked = jest.mocked(api);
const notifications = jest.mocked(Notifications);

beforeEach(() => {
  mocked.fetchPreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.fetchProfile.mockReset().mockResolvedValue(PROFILE);
  mocked.fetchGoals.mockReset().mockResolvedValue(null);
  mocked.fetchMealLogs.mockReset().mockResolvedValue([]);
  mocked.updatePreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.updateProfile.mockReset().mockResolvedValue(PROFILE);
});

async function renderProfile() {
  await render(
    <ThemeProvider>
      <ProfileScreen profile={PROFILE} onProfileChanged={jest.fn()} />
    </ThemeProvider>,
  );
  await screen.findByRole("header", { name: "Meal reminders" });
}
const time = (slot: string) => screen.getByLabelText(`${slot} reminder time`);
const save = () => fireEvent.press(screen.getByRole("button", { name: "Save preferences" }));

describe("ProfileScreen meal reminders and budget alerts", () => {
  it("explains budget alerts as tracked estimates, and how phone reminders work", async () => {
    await renderProfile();
    expect(screen.getByText(/not your\s+Cal Poly account/)).toBeTruthy();
    expect(screen.getByText(/come as phone notifications at these times, even when the app is closed/)).toBeTruthy();
    expect(screen.getByText(/open the app at least once a week/)).toBeTruthy();
  });

  it("saves the chosen times and days (days in week order); a cleared time is off", async () => {
    await renderProfile();
    await fireEvent.changeText(time("Breakfast"), "08:00");
    await fireEvent.changeText(time("Breakfast"), "");
    await fireEvent.changeText(time("Lunch"), "12:30");
    await fireEvent.press(screen.getByRole("button", { name: "Fri" }));
    await fireEvent.press(screen.getByRole("button", { name: "Mon" }));
    await save();
    await waitFor(() =>
      expect(mocked.updatePreferences).toHaveBeenCalledWith(
        expect.objectContaining({
          meal_reminder_days: ["mon", "fri"],
          breakfast_reminder: null,
          lunch_reminder: "12:30",
          dinner_reminder: null,
        }),
      ),
    );
  });

  it("won't save a badly typed time, or times with no days", async () => {
    await renderProfile();
    await fireEvent.changeText(time("Dinner"), "6pm");
    await fireEvent.press(screen.getByRole("button", { name: "Sat" }));
    await save();
    expect(await screen.findByText("Reminder times must be like 12:30 PM.")).toBeTruthy();
    await fireEvent.changeText(time("Dinner"), "6:00");
    await fireEvent.press(screen.getByRole("button", { name: "Sat" }));
    await save();
    expect(await screen.findByText("Choose at least one day for your meal reminders.")).toBeTruthy();
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("asks to allow notifications only when a reminder is saved, then schedules it on the phone", async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ status: "undetermined" } as never);
    notifications.requestPermissionsAsync.mockResolvedValue({ status: "granted" } as never);
    await renderProfile();
    await save();
    await waitFor(() => expect(mocked.updatePreferences).toHaveBeenCalledTimes(1));
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();

    await fireEvent.changeText(time("Lunch"), "12:30");
    await fireEvent.press(screen.getByRole("button", { name: "Mon" }));
    await save();
    expect(await screen.findByText("Preferences saved. Meal reminders are scheduled on this phone.")).toBeTruthy();
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("says reminders stay in the app when notifications aren't allowed", async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ status: "undetermined" } as never);
    notifications.requestPermissionsAsync.mockResolvedValue({ status: "denied" } as never);
    await renderProfile();
    expect(screen.queryByText(/Notifications are off for PolyProvision/)).toBeNull();
    await fireEvent.changeText(time("Dinner"), "6:00");
    await fireEvent.press(screen.getByRole("button", { name: "Tue" }));
    await save();
    expect(await screen.findByText(/Notifications are off for PolyProvision, so reminders only show in the app/)).toBeTruthy();
  });

  it("takes 12-hour times with AM/PM and saves them as 24-hour", async () => {
    mocked.fetchPreferences.mockResolvedValue({ ...PREFERENCES, meal_reminder_days: ["wed"], dinner_reminder: "18:30" });
    await renderProfile();
    // A saved 18:30 shows as 6:30 PM.
    expect(time("Dinner").props.value).toBe("6:30");
    expect(screen.getByRole("button", { name: "Dinner PM" }).props.accessibilityState).toMatchObject({ selected: true });

    await fireEvent.changeText(time("Breakfast"), "7:15"); // AM by default
    await fireEvent.changeText(time("Lunch"), "12:00"); // PM by default: noon
    await fireEvent.press(screen.getByRole("button", { name: "Dinner AM" })); // 6:30 AM: before lunch
    await save();
    expect(await screen.findByText("Reminder times must go breakfast, then lunch, then dinner.")).toBeTruthy();
    expect(mocked.updatePreferences).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Dinner PM" }));
    await save();
    await waitFor(() =>
      expect(mocked.updatePreferences).toHaveBeenCalledWith(
        expect.objectContaining({ breakfast_reminder: "07:15", lunch_reminder: "12:00", dinner_reminder: "18:30" }),
      ),
    );
  });
});
