import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/App.css"), "utf8");

describe("dark mode back button", () => {
  it("keeps the chevron visible inside its circle", () => {
    const selector = 'html[data-theme="dark"] .back-button img {';
    const start = css.lastIndexOf(selector);
    expect(start).toBeGreaterThan(-1);
    // brightness(0) paints the circle and the chevron the same color.
    const shared = css.indexOf('.meal-card-meta img {\n  filter: brightness(0)');
    expect(start).toBeGreaterThan(shared);
    expect(css.slice(start, css.indexOf("}", start))).not.toContain("brightness(0)");
  });
});
