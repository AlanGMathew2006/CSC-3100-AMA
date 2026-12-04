import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/App.css"), "utf8");

function rule(selector: string) {
  const start = css.indexOf(`${selector} {`);
  expect(start, `rule ${selector}`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
}

function value(block: string, property: string) {
  const match = new RegExp(`(?<![-\\w])${property}:\\s*([^;]+);`).exec(block);
  return match?.[1].trim() ?? "";
}

// App.css has several dark-theme blocks; the last one that sets the variable wins.
function darkVariable(name: string) {
  const blocks = css.matchAll(/html\[data-theme="dark"\] \{([^}]*)\}/g);
  return [...blocks].map((block) => value(block[1], name)).filter(Boolean).at(-1) ?? "";
}

function hex(color: string): string {
  const variable = /^var\((--[\w-]+)\)$/.exec(color);
  if (variable) {
    return hex(darkVariable(variable[1]));
  }
  return color;
}

function luminance(color: string) {
  const channels = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("brand header logo color", () => {
  const lightColor = hex(value(rule(":root"), "color"));
  const darkRule = rule(
    'html[data-theme="dark"] .page-shell--dashboard > .brand-header'
  );
  const darkColor = hex(value(darkRule, "color"));
  const darkBackground = hex(value(darkRule, "background-color"));

  it("uses a different Poly color in dark mode than in light mode", () => {
    expect(darkColor).not.toBe(lightColor);
  });

  it("keeps Poly readable on the dark page", () => {
    expect(contrast(darkColor, darkBackground)).toBeGreaterThanOrEqual(4.5);
  });
});
