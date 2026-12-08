import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nutrientUnavailable } from "./nutrients.js";

describe("nutrientUnavailable", () => {
  it("is false with no logs, since nothing eaten really is 0", () => {
    assert.equal(nutrientUnavailable([], "fat_g"), false);
    assert.equal(nutrientUnavailable(undefined, "fat_g"), false);
  });

  it("is true when no logged meal has the value", () => {
    assert.equal(nutrientUnavailable([{ fat_g: null }, {}], "fat_g"), true);
  });

  it("is false when any logged meal has it, even 0", () => {
    assert.equal(nutrientUnavailable([{ fat_g: null }, { fat_g: 0 }], "fat_g"), false);
  });
});
