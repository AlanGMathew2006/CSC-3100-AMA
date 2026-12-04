import { dark, light } from "./tokens";

describe("logo color", () => {
  it("uses a different Poly color in dark mode than in light mode", () => {
    expect(dark.brandText).not.toBe(light.brandText);
  });

  it("does not match the dark page background", () => {
    expect(dark.brandText).not.toBe(dark.pageBg);
    expect(dark.brandText).toBe(dark.text);
  });
});
