import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, type Mock } from "vitest";
import type { ComponentProps } from "react";
import type { Profile, UserPreferences } from "@csc-3100-ama/shared";
import * as api from "../lib/api";
import { ProfilePage } from "../pages/app/ProfilePage";
import { PREFERENCES, PROFILE } from "./fixtures";

// Profile in tests: the files using these call vi.mock("../../lib/api").
const mocked = vi.mocked(api);

// What the server has before each test; saves answer with the saved fields applied.
export function mockProfileApi() {
  mocked.fetchPreferences.mockReset().mockResolvedValue(PREFERENCES);
  mocked.fetchProfile.mockReset().mockResolvedValue(PROFILE);
  mocked.fetchGoals.mockReset().mockResolvedValue(null);
  mocked.fetchLocations.mockReset().mockResolvedValue([]);
  mocked.fetchMealLogs.mockReset().mockResolvedValue([]);
  mocked.updatePreferences
    .mockReset()
    .mockImplementation(async (fields: Partial<UserPreferences>) => ({ ...PREFERENCES, ...fields }));
  mocked.updateProfile.mockReset().mockImplementation(async (fields) => ({ ...PROFILE, ...fields }) as Profile);
  mocked.saveGoals.mockReset().mockImplementation(async (fields) => ({
    calories: null,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    ...fields,
  }));
}

type Handlers = Record<"onNavigate" | "onProfileChanged" | "onToast", Mock>;

export function renderProfile(props: Partial<ComponentProps<typeof ProfilePage>> = {}): Handlers {
  const handlers = { onNavigate: vi.fn(), onProfileChanged: vi.fn(), onToast: vi.fn() };
  render(<ProfilePage profile={PROFILE} {...handlers} {...props} />);
  return handlers;
}

// Opens a section from the list by its row (the row's name starts with the section's title).
export async function openSection(title: string) {
  await userEvent.click(
    await screen.findByRole("button", { name: (name) => name.startsWith(title) }),
  );
  await screen.findByRole("heading", { level: 1, name: title });
}

export const saveSection = () => userEvent.click(screen.getByRole("button", { name: "Save" }));
