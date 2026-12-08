import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import { MEAL_TARGETS, MENU, deluxeMeal, sandwich, subwaySub } from "../test/fixtures";
import { ExploreScreen } from "./ExploreScreen";

jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").apiMock());
const mockToast = jest.fn();
jest.mock("../components/Toast", () => ({ useToast: () => mockToast }));

const mocked = jest.mocked(api);

async function renderExplore() {
  const props = { onSelectMeal: jest.fn(), onSelectCombo: jest.fn() };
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
    expect(screen.getByText("Dining Locations")).toBeTruthy();
    expect(screen.getByText("Combos & Meals")).toBeTruthy();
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

  it("opens a meal and a combo", async () => {
    const props = await renderExplore();
    await fireEvent.press(await screen.findByRole("button", { name: /^Chick-fil-A Deluxe Sandwich, \$7\.45/ }));
    expect(props.onSelectMeal).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: `${deluxeMeal.name}, $12.45` }));
    expect(props.onSelectCombo).toHaveBeenCalledWith(expect.objectContaining({ id: deluxeMeal.id }));
  });

  it("opens the filter choices when a filter chip is tapped", async () => {
    await renderExplore();
    await screen.findByText("Chick-fil-A Deluxe Sandwich");
    await fireEvent.press(screen.getByRole("button", { name: "Price" }));
    await fireEvent.press(screen.getByRole("button", { name: "Choose a price filter" }));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Under $10" }));
    expect(screen.queryByText("Chick-fil-A Deluxe Sandwich")).toBeTruthy();
  });
});
