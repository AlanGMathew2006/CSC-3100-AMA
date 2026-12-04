import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nutrientUnavailable } from "./nutrients.js";

describe("nutrientUnavailable", () => {
  it("is false with no logs, since nothing eaten really is 0", () => {
    assert.equal(nutrientUnavailable([], "fiber_g"), false);
    assert.equal(nutrientUnavailable(undefined, "fiber_g"), false);
  });

  it("is true when no logged meal has the value", () => {
    assert.equal(nutrientUnavailable([{ fiber_g: null }, {}], "fiber_g"), true);
  });

  it("is false when any logged meal has it, even 0", () => {
    assert.equal(nutrientUnavailable([{ fiber_g: null }, { fiber_g: 0 }], "fiber_g"), false);
  });
});
