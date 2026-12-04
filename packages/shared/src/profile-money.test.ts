import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changedMoney, moneyFields } from "./profile-money.js";

const loaded = moneyFields({ dining_dollars_balance: 276.38, daily_spending_target: null });

describe("changedMoney", () => {
  it("shows a missing daily target as an empty field", () => {
    assert.deepEqual(loaded, { balance: "276.38", target: "" });
  });

  it("sends nothing when neither field was edited", () => {
    assert.deepEqual(changedMoney(loaded, { ...loaded }), {});
  });

  it("sends only the edited field", () => {
    assert.deepEqual(changedMoney(loaded, { ...loaded, target: "20" }), { daily_spending_target: 20 });
    assert.deepEqual(changedMoney(loaded, { ...loaded, balance: "300" }), { dining_dollars_balance: 300 });
  });
});
