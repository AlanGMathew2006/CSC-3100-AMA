import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { PREFERENCES } from "../../test/fixtures";
import { mockProfileApi, openSection, renderProfile as renderList, saveSection } from "../../test/profile";

// The API layer is mocked; no network, no Supabase.
vi.mock("../../lib/api");
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, signOut: vi.fn() }),
}));

const mocked = vi.mocked(api);

// Opens the Allergens & avoided foods section.
async function renderProfile() {
  const handlers = renderList();
  await openSection("Allergens & avoided foods");
  return handlers;
}

beforeEach(() => {
  mockProfileApi();
});

describe("ProfilePage allergens and avoided foods", () => {
  it("shows every tracked allergen with a readable label, none selected by default", async () => {
    await renderProfile();
    for (const label of ["Milk", "Egg", "Wheat", "Soy", "Peanut", "Tree nuts", "Fish", "Shellfish", "Sesame"]) {
      const chip = await screen.findByRole("button", { name: label });
      expect(chip.getAttribute("aria-pressed")).toBe("false");
    }
  });

  it("loads existing allergens and avoided foods", async () => {
    mocked.fetchPreferences.mockResolvedValue({
      ...PREFERENCES,
      allergens: ["peanut", "Dairy"],
      excluded_foods: ["mushroom"],
    });
    await renderProfile();
    expect((await screen.findByRole("button", { name: "Peanut" })).getAttribute("aria-pressed")).toBe("true");
    // An older value like "Dairy" counts as milk.
    expect(screen.getByRole("button", { name: "Milk" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Egg" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Remove mushroom" })).toBeTruthy();
  });

  it("saves the selected allergens and avoided foods", async () => {
    const user = userEvent.setup();
    const { onProfileChanged, onToast } = await renderProfile();

    await user.click(await screen.findByRole("button", { name: "Tree nuts" }));
    await user.click(screen.getByRole("button", { name: "Sesame" }));
    await user.click(screen.getByRole("button", { name: "Sesame" })); // off again
    await user.type(screen.getByLabelText("Food to avoid"), "  Mushroom ");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await saveSection();

    expect(mocked.updatePreferences).toHaveBeenCalledWith({ allergens: ["tree_nut"], excluded_foods: ["Mushroom"] });
    expect(onToast).toHaveBeenCalledWith("Allergens & avoided foods saved.");
    expect(onProfileChanged).toHaveBeenCalled();
  });

  it("adds a food with Enter, ignores duplicates and removes foods", async () => {
    const user = userEvent.setup();
    await renderProfile();
    const input = await screen.findByLabelText("Food to avoid");

    await user.type(input, "olives{Enter}");
    await user.type(input, "Olives{Enter}");
    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Remove olives" }));
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
    expect(mocked.updatePreferences).not.toHaveBeenCalled();
  });

  it("explains that meals without verified allergen info are hidden", async () => {
    const user = userEvent.setup();
    await renderProfile();
    expect(screen.queryByText(/without verified allergen information/)).toBeNull();
    await user.click(await screen.findByRole("button", { name: "Milk" }));
    expect(screen.getByText(/without verified allergen information/)).toBeTruthy();
  });

  it("shows an error and doesn't claim success when saving fails", async () => {
    const user = userEvent.setup();
    mocked.updatePreferences.mockRejectedValue(new Error("Can't reach the PolyProvision server. Try again."));
    const { onProfileChanged, onToast } = await renderProfile();

    await user.click(await screen.findByRole("button", { name: "Soy" }));
    await saveSection();

    expect((await screen.findByRole("alert")).textContent).toContain("Can't reach the PolyProvision server");
    expect(onToast).not.toHaveBeenCalled();
    expect(onProfileChanged).not.toHaveBeenCalled();
  });
});
