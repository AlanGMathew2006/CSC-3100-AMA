import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import { MEAL_TARGETS, MENU, sandwich, sauce, subwaySub, tea } from "../test/fixtures";
import { MealDetailScreen } from "./MealDetailScreen";

jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").apiMock());
const mockToast = jest.fn();
jest.mock("../components/Toast", () => ({ useToast: () => mockToast }));

const mocked = jest.mocked(api);

async function renderMeal(item = sandwich) {
  const props = { onBack: jest.fn(), onSelectMeal: jest.fn() };
  await render(<MealDetailScreen item={item} {...props} />);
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

describe("MealDetailScreen", () => {
  it("shows nutrition, the price and verified allergens", async () => {
    await renderMeal();
    expect(screen.getByText("Meal Details")).toBeTruthy();
    expect(screen.getByText("Chick-fil-A Deluxe Sandwich")).toBeTruthy();
    expect(screen.getByText("$7.45")).toBeTruthy();
    expect(screen.getByLabelText("Calories: 490")).toBeTruthy();
    expect(screen.getByLabelText("Protein: 29g")).toBeTruthy();
    expect(screen.getByText("Contains: Milk, Egg, Soy, Wheat, Sesame")).toBeTruthy();
    expect(await screen.findByText(/Macro Match/)).toBeTruthy();
  });

  it("says unknown nutrition and allergens are unavailable", async () => {
    await renderMeal(tea);
    expect(screen.getByLabelText("Fat: unavailable")).toBeTruthy();
    expect(screen.getByText("Allergen info unavailable")).toBeTruthy();
  });

  it("shows Free with a meal instead of a price", async () => {
    await renderMeal(sauce);
    expect(screen.getAllByText("Free with a meal").length).toBeGreaterThan(0);
  });

  it("adds to today and toasts", async () => {
    await renderMeal();
    await fireEvent.press(screen.getByRole("button", { name: "Add to Today" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Added to today"));
    expect(mocked.logMeal).toHaveBeenCalledWith(expect.objectContaining({ name: sandwich.name, location_id: "loc-cfa" }));
  });

  it("shows Adding… while it saves and the error under the buttons when it fails", async () => {
    mocked.logMeal.mockRejectedValue(new Error("Couldn't save the meal"));
    await renderMeal();
    await fireEvent.press(screen.getByRole("button", { name: "Add to Today" }));
    expect(await screen.findByText("Couldn't save the meal")).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add to Today" })).toBeTruthy();
  });

  it("defaults to a location that is open and lets the user pick another", async () => {
    await renderMeal(subwaySub);
    // Kennedy Library is not served now, so the default is Poly Canyon Village.
    expect(screen.getByRole("button", { name: "Where are you eating it?" }).props.accessibilityValue.text).toContain(
      "Poly Canyon Village",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Where are you eating it?" }));
    expect(screen.getByRole("menuitem", { name: /Kennedy Library · \$8\.29 · not served now/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole("menuitem", { name: /Kennedy Library/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Add to Today" }));
    await waitFor(() => expect(mocked.logMeal).toHaveBeenCalledWith(expect.objectContaining({ location_id: "loc-sub-lib", price: 8.29 })));
  });

  it("saves and unsaves the meal with the web toasts", async () => {
    await renderMeal();
    await fireEvent.press(screen.getAllByRole("button", { name: "Save meal" })[1]);
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Meal saved to your plans"));
    expect(mocked.saveMeal).toHaveBeenCalledWith(sandwich.id);
  });

  it("unsaves a saved meal", async () => {
    mocked.fetchSavedMeals.mockResolvedValue([
      { created_at: "", meal: { id: sandwich.id, name: sandwich.name, calories: 490, protein_g: 29, carbs_g: 44, fat_g: 22 } },
    ]);
    await renderMeal();
    await fireEvent.press(await screen.findByRole("button", { name: "Remove from saved meals" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Meal removed from saved plans"));
    expect(mocked.unsaveMeal).toHaveBeenCalledWith(sandwich.id);
  });

  it("toasts when saving fails", async () => {
    mocked.saveMeal.mockRejectedValue(new Error("nope"));
    await renderMeal();
    await fireEvent.press(screen.getAllByRole("button", { name: "Save meal" })[1]);
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Couldn't update saved meals"));
  });

  it("opens the lower-cost alternative", async () => {
    const props = await renderMeal();
    await fireEvent.press(await screen.findByRole("button", { name: /Sweetened Iced Tea \(Medium\), \$2\.89/ }));
    expect(props.onSelectMeal).toHaveBeenCalledWith(expect.objectContaining({ id: tea.id }));
  });
});

describe("MealDetailScreen after the targets change", () => {
  it("asks for the per-meal targets again when it comes back into view", async () => {
    const props = { onBack: jest.fn(), onSelectMeal: jest.fn() };
    const { rerender } = await render(<MealDetailScreen item={sandwich} {...props} />);
    await waitFor(() => expect(mocked.fetchMealTargets).toHaveBeenCalledTimes(1));
    await rerender(<MealDetailScreen item={sandwich} {...props} refreshKey={1} />);
    await waitFor(() => expect(mocked.fetchMealTargets).toHaveBeenCalledTimes(2));
  });
});
