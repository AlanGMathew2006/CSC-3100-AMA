import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import { MEAL_TARGETS, MENU, plate, subwaySub } from "../test/fixtures";
import { LocationScreen } from "./LocationScreen";

jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").apiMock());
const mockToast = jest.fn();
jest.mock("../components/Toast", () => ({ useToast: () => mockToast }));

const mocked = jest.mocked(api);

async function renderLocation(locationId: string) {
  const props = { onBack: jest.fn(), onSelectMeal: jest.fn(), onSelectCombo: jest.fn() };
  await render(<LocationScreen locationId={locationId} {...props} />);
  return props;
}

beforeEach(() => {
  mockToast.mockReset();
  mocked.fetchMenu.mockReset().mockResolvedValue(MENU);
  mocked.fetchMealTargets.mockReset().mockResolvedValue(MEAL_TARGETS);
  mocked.fetchSavedMeals.mockReset().mockResolvedValue([]);
  mocked.logMeal.mockReset().mockResolvedValue({ id: "log-1", name: "Logged meal" });
});

describe("LocationScreen", () => {
  it("shows the location's combos first, then its items by category, and goes back", async () => {
    const props = await renderLocation("loc-panda");
    expect(await screen.findByText("Panda Express (1901 Marketplace)")).toBeTruthy();
    expect(screen.getAllByText("Open").length).toBeGreaterThan(0);
    const headers = screen.getAllByRole("header").map((header) => header.props.children);
    expect(headers).toEqual(["Plates & combos", "Bases", "Entrees"]);
    await fireEvent.press(screen.getByRole("button", { name: `${plate.name}, $11.30` }));
    expect(props.onSelectCombo).toHaveBeenCalledWith(plate);

    await fireEvent.press(screen.getByRole("button", { name: "Back to locations" }));
    expect(props.onBack).toHaveBeenCalled();
  });

  it("adds a meal at this location's price right away, even when it's sold elsewhere too", async () => {
    const props = await renderLocation("loc-sub-pcv");
    await fireEvent.press(await screen.findByRole("button", { name: `Add ${subwaySub.name} to today` }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Added to today"));
    expect(mocked.logMeal).toHaveBeenCalledWith(
      expect.objectContaining({ meal_id: subwaySub.id, location_id: "loc-sub-pcv", price: 8.49 }),
    );
    expect(props.onSelectMeal).not.toHaveBeenCalled();
  });

  it("says when the location isn't on the menu any more", async () => {
    await renderLocation("gone");
    expect(await screen.findByText("This location isn't on the menu right now.")).toBeTruthy();
  });
});
