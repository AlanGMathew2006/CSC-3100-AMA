import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { macroScoreBand, macroScoreText } from "./macro-labels.js";

describe("macroScoreBand", () => {
  it("is high from 80, mid from 60, low below that", () => {
    assert.equal(macroScoreBand(100), "high");
    assert.equal(macroScoreBand(80), "high");
    assert.equal(macroScoreBand(79), "mid");
    assert.equal(macroScoreBand(60), "mid");
    assert.equal(macroScoreBand(59), "low");
    assert.equal(macroScoreBand(0), "low");
  });

  it("is low when the score is unknown, and the text says so", () => {
    assert.equal(macroScoreBand(null), "low");
    assert.equal(macroScoreText(null), "Macro Match unavailable");
  });
});
