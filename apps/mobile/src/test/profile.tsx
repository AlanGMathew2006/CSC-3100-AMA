import type { Goals, GoalsInput, Profile, ProfileInput, UserPreferences } from "@csc-3100-ama/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps, ReactNode } from "react";
import { ToastProvider } from "../components/Toast";
import { api } from "../lib/api";
import { ProfileScreen } from "../screens/ProfileScreen";
import { ThemeProvider } from "../theme";
import { PREFERENCES, PROFILE } from "./fixtures";

// Profile in tests (src/test/profile.tsx on the web), with
// jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").profileApiMock()).

// What the server has before each test; saves answer with the saved fields applied.
export function mockProfileApi() {
  const mocked = jest.mocked(api);
  mocked.fetchPreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.fetchProfile.mockReset().mockResolvedValue(PROFILE);
  mocked.fetchGoals.mockReset().mockResolvedValue(null);
  mocked.fetchLocations.mockReset().mockResolvedValue([]);
  mocked.fetchMealLogs.mockReset().mockResolvedValue([]);
  mocked.updatePreferences
    .mockReset()
    .mockImplementation(async (fields: Partial<UserPreferences>) => ({ ...PREFERENCES, ...fields }));
  mocked.updateProfile
    .mockReset()
    .mockImplementation(async (fields: ProfileInput) => ({ ...PROFILE, ...fields }) as Profile);
  mocked.saveGoals.mockReset().mockImplementation(
    async (fields: GoalsInput): Promise<Goals> => ({ calories: null, protein_g: null, carbs_g: null, fat_g: null, ...fields }),
  );
}

type Handlers = { onProfileChanged: jest.Mock };

// Profile inside the theme and the toast, as in the app; `extra` renders next to it.
export async function renderProfile(
  props: Partial<ComponentProps<typeof ProfileScreen>> = {},
  extra?: ReactNode,
): Promise<Handlers & { rerender: (props: Partial<ComponentProps<typeof ProfileScreen>>) => Promise<void> }> {
  const handlers = { onProfileChanged: jest.fn() };
  const tree = (current: Partial<ComponentProps<typeof ProfileScreen>>) => (
    <ThemeProvider>
      <ToastProvider>
        <ProfileScreen profile={PROFILE} {...handlers} {...current} />
        {extra}
      </ToastProvider>
    </ThemeProvider>
  );
  const view = await render(tree(props));
  return { ...handlers, rerender: async (next) => void (await view.rerender(tree(next))) };
}

// Opens a section from the list by its row (the row's label starts with the section's title).
export async function openSection(title: string) {
  await fireEvent.press(await screen.findByRole("button", { name: new RegExp(`^${escape(title)},`) }));
  await screen.findByRole("button", { name: "Back to Profile" });
}

export const saveSection = () => fireEvent.press(screen.getByRole("button", { name: "Save" }));

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
