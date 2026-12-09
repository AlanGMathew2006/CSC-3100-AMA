import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { MEAL_TARGETS, MENU, deluxeMeal, plate, sandwich, subwaySub } from "../../test/fixtures";
import { MenuPage } from "./MenuPage";
import { EXPLORE_START } from "./exploreView";

vi.mock("../../lib/api");
const mocked = vi.mocked(api);

// Explore with its view kept outside, as App keeps it.
function renderMenu() {
  const props = { onNavigate: vi.fn(), onSelectMeal: vi.fn(), onSelectCombo: vi.fn(), onToast: vi.fn() };
  function Explore() {
    const [view, setView] = useState(EXPLORE_START);
    return <MenuPage view={view} onViewChange={setView} {...props} />;
  }
  render(<Explore />);
  return props;
}

const card = async (name: string) =>
  (await screen.findByRole("button", { name: `Add ${name} to today` })).closest("article")!;

beforeEach(() => {
  mocked.fetchMenu.mockResolvedValue(MENU);
  mocked.fetchSavedMeals.mockResolvedValue([]);
  mocked.fetchMealTargets.mockResolvedValue(MEAL_TARGETS);
  mocked.logMeal.mockResolvedValue({ id: "log-1", name: "Logged meal" });
});

describe("MenuPage quick add", () => {
  it("adds an item sold at one place right away", async () => {
    const props = renderMenu();
    await userEvent.click(within(await card(sandwich.name)).getByRole("button", { name: `Add ${sandwich.name} to today` }));
    await waitFor(() => expect(props.onToast).toHaveBeenCalledWith("Added to today"));
    expect(mocked.logMeal).toHaveBeenCalledWith(expect.objectContaining({ meal_id: sandwich.id, price: 7.45 }));
  });

  it("opens the details to pick a location when the item is sold at two places", async () => {
    const props = renderMenu();
    await userEvent.click(within(await card(subwaySub.name)).getByRole("button", { name: `Add ${subwaySub.name} to today` }));
    expect(props.onSelectMeal).toHaveBeenCalledWith(subwaySub);
    expect(mocked.logMeal).not.toHaveBeenCalled();
  });

  it("says a free sauce is free with a meal, on the card and in the toast", async () => {
    const props = renderMenu();
    const sauceCard = await card("Chick-fil-A Sauce");
    expect(within(sauceCard).getByText("Free with a meal")).toBeTruthy();
    await userEvent.click(within(sauceCard).getByRole("button", { name: "Add Chick-fil-A Sauce to today" }));
    await waitFor(() =>
      expect(props.onToast).toHaveBeenCalledWith("Added to today. Free with a meal, not counted toward spending."),
    );
  });

  it("tells the user in a toast when quick add fails, since the error banner may be scrolled away", async () => {
    mocked.logMeal.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    const props = renderMenu();
    await userEvent.click(within(await card(sandwich.name)).getByRole("button", { name: `Add ${sandwich.name} to today` }));
    await waitFor(() =>
      expect(props.onToast).toHaveBeenCalledWith("Couldn't add to today: Can't reach the PolyProvision server. Try again."),
    );
    expect(within(await card(sandwich.name)).getByRole("button", { name: `Add ${sandwich.name} to today` })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("shows unknown nutrition on a card as unavailable, and rounds the rest", async () => {
    mocked.fetchMenu.mockResolvedValue({
      ...MENU,
      items: [{ ...sandwich, id: "mystery", name: "Mystery Wrap", calories: null, protein_g: 18.6 }, ...MENU.items],
    });
    renderMenu();
    const mystery = within(await card("Mystery Wrap"));
    expect(mystery.getByText("cal unavailable")).toBeTruthy();
    expect(mystery.getByText("19g protein")).toBeTruthy();
    expect(mystery.queryByText(/—/)).toBeNull();
  });

  it("shows combos only while searching or filtering by location, and opens one", async () => {
    const props = renderMenu();
    await card(sandwich.name);
    expect(screen.queryByRole("heading", { name: "Plates & combos" })).toBeNull();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search meals or locations" }), "deluxe");
    const combos = screen.getByRole("region", { name: "Plates & combos" });
    expect(within(combos).queryByRole("button", { name: /^Panda Express/ })).toBeNull();
    await userEvent.click(within(combos).getByRole("button", { name: /Chick-fil-A Deluxe Sandwich Meal/ }));
    expect(props.onSelectCombo).toHaveBeenCalledWith(deluxeMeal);
  });
});

const openFilters = async () => {
  await card(sandwich.name);
  await userEvent.click(screen.getByRole("button", { name: "Filters" }));
};
const shownMeals = () =>
  screen.getAllByRole("button", { name: /^Add .* to today$/ }).map((button) => button.getAttribute("aria-label"));

describe("MenuPage sort and filters", () => {
  it("tells apart restaurants that share a campus area", async () => {
    renderMenu();
    await openFilters();
    const names = within(screen.getByRole("combobox", { name: "Location" }))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(names).toContain("Chick-fil-A (1901 Marketplace)");
    expect(names).toContain("Panda Express (1901 Marketplace)");
    expect(new Set(names).size).toBe(names.length);
  });

  it("combines filters, counts them, and clears them", async () => {
    renderMenu();
    await openFilters();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Location" }), "Chick-fil-A (1901 Marketplace)");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Protein" }), "20g or more");
    expect(shownMeals()).toEqual([`Add ${sandwich.name} to today`]);
    expect(screen.getByRole("status").textContent).toBe("1 meal");
    expect(screen.getByRole("button", { name: "Filters · 2" }).getAttribute("aria-expanded")).toBe("true");
    // A location filter also lists that location's combos.
    expect(within(screen.getByRole("region", { name: "Plates & combos" })).getByText(deluxeMeal.name)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
    expect(shownMeals().length).toBe(MENU.items.length);
  });

  it("sorts apart from the filters, starting with Best match", async () => {
    renderMenu();
    await card(sandwich.name);
    const sort = screen.getByRole("combobox", { name: "Sort meals" }) as HTMLSelectElement;
    expect(sort.value).toBe("best");
    expect([...sort.options].map((o) => o.textContent)).toEqual([
      "Best match",
      "Lowest price",
      "Most protein",
      "Fewest calories",
      "A–Z",
    ]);
    await userEvent.selectOptions(sort, "Most protein");
    expect(shownMeals()[0]).toBe(`Add ${sandwich.name} to today`);
    await userEvent.selectOptions(sort, "A–Z");
    expect(shownMeals()[0]).toBe("Add Broccoli Beef to today");
  });
});

describe("MenuPage locations", () => {
  const openLocations = async () => {
    const props = renderMenu();
    await card(sandwich.name);
    await userEvent.click(screen.getByRole("tab", { name: "Locations" }));
    return props;
  };

  it("has Meals and Locations tabs", async () => {
    renderMenu();
    await card(sandwich.name);
    expect(screen.getByRole("tab", { name: "Meals" }).getAttribute("aria-selected")).toBe("true");
    await userEvent.click(screen.getByRole("tab", { name: "Locations" }));
    expect(screen.getByRole("tab", { name: "Locations" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "Locations" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Sort meals" })).toBeNull();
  });

  it("lists each location with its status and meal count, narrowed by search", async () => {
    await openLocations();
    const rows = () => within(screen.getByRole("tabpanel")).getAllByRole("button").map((row) => row.textContent);
    expect(rows()).toContain("Panda Express (1901 Marketplace)4 mealsOpen");
    expect(rows()).toContain("Subway (Kennedy Library)1 mealClosed");
    await userEvent.type(screen.getByRole("searchbox"), "subway");
    expect(rows()).toEqual(["Subway (Kennedy Library)1 mealClosed", "Subway (Poly Canyon Village)1 mealOpen"]);
    await userEvent.type(screen.getByRole("searchbox"), " nowhere");
    expect(screen.getByText("No locations match “subway nowhere”.")).toBeTruthy();
  });

  it("opens a location with its combos first, then its items by category", async () => {
    await openLocations();
    await userEvent.click(screen.getByRole("button", { name: /^Panda Express \(1901 Marketplace\)/ }));
    const heading = screen.getByRole("heading", { level: 1, name: "Panda Express (1901 Marketplace)" });
    expect(document.activeElement).toBe(heading);
    const sections = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(sections).toEqual(["Plates & combos", "Bases", "Entrees"]);
    expect(within(screen.getByRole("region", { name: "Plates & combos" })).getByText(plate.name)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Back to locations" }));
    expect(screen.getByRole("tab", { name: "Locations" }).getAttribute("aria-selected")).toBe("true");
  });

  it("adds a meal at this location's price right away, even when it's sold elsewhere too", async () => {
    const props = await openLocations();
    await userEvent.click(screen.getByRole("button", { name: /^Subway \(Poly Canyon Village\)/ }));
    await userEvent.click(screen.getByRole("button", { name: `Add ${subwaySub.name} to today` }));
    await waitFor(() =>
      expect(mocked.logMeal).toHaveBeenCalledWith(
        expect.objectContaining({ meal_id: subwaySub.id, location_id: "loc-sub-pcv", price: 8.49 }),
      ),
    );
    expect(props.onSelectMeal).not.toHaveBeenCalled();
  });
});
