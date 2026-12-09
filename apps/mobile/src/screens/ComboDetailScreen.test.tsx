import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { api } from "../lib/api";
import { MENU, deluxeMeal, plate, tacoCombo } from "../test/fixtures";
import { ComboDetailScreen } from "./ComboDetailScreen";
import type { MenuCombo } from "@csc-3100-ama/shared";

jest.mock("../lib/api", () => jest.requireActual("../test/apiMock").apiMock());
const mockToast = jest.fn();
jest.mock("../components/Toast", () => ({ useToast: () => mockToast }));

const mocked = jest.mocked(api);

async function renderCombo(combo: MenuCombo) {
  const onBack = jest.fn();
  await render(<ComboDetailScreen combo={combo} onBack={onBack} />);
  return { onBack };
}

async function pick(field: string, option: string) {
  await fireEvent.press(await screen.findByRole("button", { name: field }));
  await fireEvent.press(screen.getByRole("menuitem", { name: option }));
}

const addDisabled = () => screen.getByRole("button", { name: /Add to Today|Adding…/ }).props.accessibilityState.disabled;

beforeEach(() => {
  mockToast.mockReset();
  mocked.fetchMenu.mockReset().mockResolvedValue(MENU);
  mocked.logMeal.mockReset().mockResolvedValue({ id: "log-1", name: "Logged meal" });
});

describe("ComboDetailScreen, build your own", () => {
  it("keeps Add to Today disabled until the base and every entree are picked", async () => {
    await renderCombo(plate);
    expect(await screen.findByText("Build your plate")).toBeTruthy();
    expect(addDisabled()).toBe(true);
    expect(screen.getByText("Choose a base and 2 entrees to see the totals.")).toBeTruthy();

    await pick("Base", "Chow Mein");
    await pick("Entree 1", "The Original Orange Chicken");
    expect(addDisabled()).toBe(true);
    await pick("Entree 2", "Broccoli Beef");
    expect(addDisabled()).toBe(false);
    expect(screen.getByLabelText("Calories: 1230")).toBeTruthy();
    expect(screen.getByLabelText("Fat: 44g")).toBeTruthy();
  });

  it("halves a half-and-half base and logs the combo at its price", async () => {
    const { onBack } = await renderCombo(plate);
    await pick("Base", "Chow Mein");
    await pick("Half and half (optional)", "Fried Rice");
    await pick("Entree 1", "The Original Orange Chicken");
    await pick("Entree 2", "The Original Orange Chicken");
    expect(screen.getByLabelText("Fat: 63g")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add to Today" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Added to today"));
    expect(mocked.logMeal).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Plate: Chow Mein + Fried Rice + 2× The Original Orange Chicken", price: 11.3 }),
    );
    expect(onBack).toHaveBeenCalled();
  });
});

describe("ComboDetailScreen, fixed contents", () => {
  it("lists a verified combo's parts and shows unknown totals as unavailable", async () => {
    await renderCombo(deluxeMeal);
    expect(await screen.findByText("Chick-fil-A Deluxe Sandwich")).toBeTruthy();
    expect(screen.getByText("Source: mock")).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText("Calories: 1030")).toBeTruthy());
    expect(screen.getByLabelText("Fat: unavailable")).toBeTruthy();
    expect(addDisabled()).toBe(false);
  });

  it("says an unverified combo is unverified and logs it without nutrition", async () => {
    await renderCombo(tacoCombo);
    expect(screen.getByText("Contents unverified")).toBeTruthy();
    expect(screen.getByText("Exact contents not checked yet.")).toBeTruthy();
    expect(screen.queryByLabelText(/^Calories/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Add to Today" }));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Added to today"));
    expect(mocked.logMeal).toHaveBeenCalledWith(expect.objectContaining({ name: "3 Crunchy Taco Combo", price: 9.19 }));
  });

  it("shows a failed add under the buttons and stays on the page", async () => {
    mocked.logMeal.mockRejectedValueOnce(new Error("Couldn't save the meal"));
    const { onBack } = await renderCombo(tacoCombo);
    await fireEvent.press(screen.getByRole("button", { name: "Add to Today" }));
    expect(await screen.findByText("Couldn't save the meal")).toBeTruthy();
    expect(onBack).not.toHaveBeenCalled();
  });
});
