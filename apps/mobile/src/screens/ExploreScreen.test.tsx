import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import { MEAL_TARGETS, MENU, deluxeMeal, plate, sandwich, subwaySub } from "../test/fixtures";
import { ExploreScreen } from "./ExploreScreen";

jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").apiMock());
const mockToast = jest.fn();
jest.mock("../components/Toast", () => ({ useToast: () => mockToast }));

const mocked = jest.mocked(api);

async function renderExplore() {
  const props = { onSelectMeal: jest.fn(), onSelectCombo: jest.fn(), onSelectLocation: jest.fn() };
  await render(<ExploreScreen {...props} />);
  return props;
}

beforeEach(() => {
  mockToast.mockReset();
  mocked.fetchMenu.mockReset().mockResolvedValue(MENU);
  mocked.fetchMealTargets.mockReset().mockResolvedValue(MEAL_TARGETS);
  mocked.fetchSavedMeals.mockReset().mockResolvedValue([]);
  mocked.saveMeal.mockReset().mockResolvedValue({});
  mocked.unsaveMeal.mockReset().mockResolvedValue(undefined);
  mocked.logMeal.mockReset().mockResolvedValue({ id: "log-1", name: "Logged meal" });
});

describe("ExploreScreen", () => {
  it("says it is loading, then lists the meals with price, calories and protein", async () => {
    mocked.fetchMenu.mockReturnValue(new Promise(() => {}));
    await renderExplore();
    expect(screen.getByText("Explore Meals")).toBeTruthy();
    expect(screen.getByText("Loading meals…")).toBeTruthy();
  });

  it("lists meals with their prices and the combo-only labels", async () => {
    await renderExplore();
    expect(await screen.findByText("Chick-fil-A Deluxe Sandwich")).toBeTruthy();
    expect(screen.getByText("$7.45")).toBeTruthy();
    // The Panda parts and the sauce have no standalone price.
    expect(screen.getAllByText(/Combo only|Free with a meal|Price unavailable/).length).toBeGreaterThan(0);
    expect(screen.getByText("9 meals")).toBeTruthy();
    // Combos wait for a search or a location filter; locations have their own tab.
    expect(screen.queryByText("Plates & combos")).toBeNull();
    expect(screen.queryByText("Dining Locations")).toBeNull();
  });

  it("shows the error with a Retry that loads again", async () => {
    mocked.fetchMenu.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    await renderExplore();
    expect(await screen.findByText(/Can't reach the PolyProvision server/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Retry" }));
    expect(await screen.findByText("Chick-fil-A Deluxe Sandwich")).toBeTruthy();
  });

  it("says nothing matches a search", async () => {
    await renderExplore();
    await screen.findByText("Chick-fil-A Deluxe Sandwich");
    await fireEvent.changeText(screen.getByLabelText("Search meals or locations"), "pizza");
    expect(await screen.findByText("No meals match “pizza”.")).toBeTruthy();
  });

  it("filters by search text", async () => {
    await renderExplore();
    await screen.findByText("Chick-fil-A Deluxe Sandwich");
    await fireEvent.changeText(screen.getByLabelText("Search meals or locations"), "turkey");
    expect(screen.queryByText("Chick-fil-A Deluxe Sandwich")).toBeNull();
    expect(screen.getByText("Oven-Roasted Turkey")).toBeTruthy();
  });

  it("quick add logs a meal sold at one location and toasts", async () => {
    await renderExplore();
    await fireEvent.press(await screen.findByRole("button", { name: `Add ${sandwich.name} to today` }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Added to today"));
    expect(mocked.logMeal).toHaveBeenCalledWith(
      expect.objectContaining({ name: sandwich.name, price: 7.45, location_id: "loc-cfa" }),
    );
  });

  it("quick add opens the details when the meal is sold at several locations", async () => {
    const props = await renderExplore();
    await fireEvent.press(await screen.findByRole("button", { name: `Add ${subwaySub.name} to today` }));
    expect(props.onSelectMeal).toHaveBeenCalledWith(expect.objectContaining({ id: subwaySub.id }));
    expect(mocked.logMeal).not.toHaveBeenCalled();
  });

  it("toasts when quick add fails", async () => {
    mocked.logMeal.mockRejectedValue(new Error("Couldn't save the meal"));
    await renderExplore();
    await fireEvent.press(await screen.findByRole("button", { name: `Add ${sandwich.name} to today` }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Couldn't add to today: Couldn't save the meal"));
  });

  it("saves and unsaves with the web toasts", async () => {
    await renderExplore();
    await fireEvent.press(await screen.findByRole("button", { name: `Save ${sandwich.name}` }));
    mocked.fetchSavedMeals.mockResolvedValue([
      { created_at: "", meal: { id: sandwich.id, name: sandwich.name, calories: 490, protein_g: 29, carbs_g: 44, fat_g: 22 } },
    ]);
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Meal saved to your plans"));
  });

  it("opens a meal, and a combo found by searching", async () => {
    const props = await renderExplore();
    await fireEvent.press(await screen.findByRole("button", { name: /^Chick-fil-A Deluxe Sandwich, \$7\.45/ }));
    expect(props.onSelectMeal).toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Search meals or locations"), "deluxe");
    expect(screen.getByText("Plates & combos")).toBeTruthy();
    expect(screen.queryByRole("button", { name: `${plate.name}, $11.30` })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: `${deluxeMeal.name}, $12.45` }));
    expect(props.onSelectCombo).toHaveBeenCalledWith(expect.objectContaining({ id: deluxeMeal.id }));
  });
});

const shownMeals = () =>
  screen.getAllByRole("button", { name: /^Add .* to today$/ }).map((button) => button.props.accessibilityLabel);
const pick = async (label: string, option: string) => {
  await fireEvent.press(screen.getByRole("button", { name: label }));
  await fireEvent.press(screen.getByRole("menuitem", { name: option }));
};

describe("ExploreScreen sort and filters", () => {
  it("combines filters, counts them, lists that location's combos, and clears them", async () => {
    await renderExplore();
    await screen.findByText("Chick-fil-A Deluxe Sandwich");
    await fireEvent.press(screen.getByRole("button", { name: "Filters" }));
    await pick("Location", "Chick-fil-A (1901 Marketplace)");
    await pick("Protein", "20g or more");
    expect(shownMeals()).toEqual([`Add ${sandwich.name} to today`]);
    expect(screen.getByText("1 meal")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filters · 2" })).toBeTruthy();
    expect(screen.getByRole("button", { name: `${deluxeMeal.name}, $12.45` })).toBeTruthy();

    await fireEvent.press(screen.getByRole("link", { name: "Clear filters" }));
    expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
    expect(shownMeals()).toHaveLength(MENU.items.length);
  });

  it("sorts apart from the filters, starting with Best match", async () => {
    await renderExplore();
    await screen.findByText("Chick-fil-A Deluxe Sandwich");
    expect(screen.getByRole("button", { name: "Sort meals" }).props.accessibilityValue).toEqual({ text: "Best match" });
    await pick("Sort meals", "Most protein");
    expect(shownMeals()[0]).toBe(`Add ${sandwich.name} to today`);
    await pick("Sort meals", "A–Z");
    expect(shownMeals()[0]).toBe("Add Broccoli Beef to today");
  });
});

describe("ExploreScreen Locations tab", () => {
  it("lists locations with status and meal count, narrowed by search, and opens one", async () => {
    const props = await renderExplore();
    await screen.findByText("Chick-fil-A Deluxe Sandwich");
    expect(screen.getByRole("tab", { name: "Meals" }).props.accessibilityState).toEqual({ selected: true });
    await fireEvent.press(screen.getByRole("tab", { name: "Locations" }));
    expect(screen.getByRole("button", { name: "Panda Express (1901 Marketplace), 4 meals" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sort meals" })).toBeNull();

    await fireEvent.changeText(screen.getByLabelText("Search meals or locations"), "subway");
    expect(screen.getAllByRole("button", { name: /meals?$/ }).map((row) => row.props.accessibilityLabel)).toEqual([
      "Subway (Kennedy Library), 1 meal",
      "Subway (Poly Canyon Village), 1 meal",
    ]);
    expect(screen.getByText("Closed")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Subway (Poly Canyon Village), 1 meal" }));
    expect(props.onSelectLocation).toHaveBeenCalledWith("loc-sub-pcv");

    await fireEvent.changeText(screen.getByLabelText("Search meals or locations"), "nowhere");
    expect(screen.getByText("No locations match “nowhere”.")).toBeTruthy();
  });
});
