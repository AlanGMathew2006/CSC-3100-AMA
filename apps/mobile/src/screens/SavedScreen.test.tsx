import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import { MENU, sandwich } from "../test/fixtures";
import { SavedScreen } from "./SavedScreen";

jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").apiMock());
const mockToast = jest.fn();
jest.mock("../components/Toast", () => ({ useToast: () => mockToast }));

const mocked = jest.mocked(api);
const saved = [
  { created_at: "", meal: { id: sandwich.id, name: sandwich.name, calories: 490, protein_g: 29, carbs_g: 44, fat_g: 22, fiber_g: null } },
  { created_at: "", meal: { id: "retired", name: "Retired Item", calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null } },
];

async function renderSaved() {
  const onSelectMeal = jest.fn();
  await render(<SavedScreen onSelectMeal={onSelectMeal} />);
  return { onSelectMeal };
}

beforeEach(() => {
  mockToast.mockReset();
  mocked.fetchMenu.mockReset().mockResolvedValue(MENU);
  mocked.fetchSavedMeals.mockReset().mockResolvedValue(saved);
  mocked.unsaveMeal.mockReset().mockResolvedValue(undefined);
  mocked.fetchMealLogs.mockReset().mockResolvedValue([
    { name: "Plate", price: 11.3, location_name: "Panda Express", eaten_at: new Date().toISOString() },
  ]);
});

describe("SavedScreen", () => {
  it("says it is loading", async () => {
    mocked.fetchSavedMeals.mockReturnValue(new Promise(() => {}));
    await renderSaved();
    expect(screen.getByText("Saved Plans")).toBeTruthy();
    expect(screen.getByText("Loading saved meals…")).toBeTruthy();
  });

  it("lists saved meals, including one that left the menu, and recent choices", async () => {
    await renderSaved();
    expect(await screen.findByText("Your Saved Meals (2)")).toBeTruthy();
    expect(screen.getByText("Chick-fil-A Deluxe Sandwich")).toBeTruthy();
    expect(screen.getByText("Retired Item")).toBeTruthy();
    expect(screen.getByText("Provision Insights")).toBeTruthy();
    expect(await screen.findByText("$11.30")).toBeTruthy();
    expect(screen.getByText(/Panda Express · Today,/)).toBeTruthy();
  });

  it("shows the empty states", async () => {
    mocked.fetchSavedMeals.mockResolvedValue([]);
    mocked.fetchMealLogs.mockResolvedValue([]);
    await renderSaved();
    expect(await screen.findByText("No saved meals yet. Explore the menu and bookmark a meal.")).toBeTruthy();
    expect(await screen.findByText("Your logged meals will appear here.")).toBeTruthy();
  });

  it("shows an error with Retry", async () => {
    mocked.fetchSavedMeals.mockRejectedValueOnce(new Error("Can't reach the PolyProvision server. Try again."));
    await renderSaved();
    expect(await screen.findByText(/Can't reach the PolyProvision server/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: "Retry" }));
    expect(await screen.findByText("Your Saved Meals (2)")).toBeTruthy();
  });

  it("opens a saved meal", async () => {
    const { onSelectMeal } = await renderSaved();
    await fireEvent.press(await screen.findByRole("button", { name: /^Chick-fil-A Deluxe Sandwich, \$7\.45/ }));
    expect(onSelectMeal).toHaveBeenCalledWith(expect.objectContaining({ id: sandwich.id }));
  });

  it("unsaves with the web toast and removes the card", async () => {
    await renderSaved();
    await fireEvent.press(await screen.findByRole("button", { name: `Remove ${sandwich.name} from saved meals` }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Meal removed from saved plans"));
    expect(mocked.unsaveMeal).toHaveBeenCalledWith(sandwich.id);
    expect(await screen.findByText("Your Saved Meals (1)")).toBeTruthy();
  });
});
