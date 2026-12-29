// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import { read, shipped } from "./shipped-files.js";

const css = read("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");

const TOKENS = [...css.matchAll(/(--text-[\w-]+)\s*:/g)].map((m) => m[1]);
const SIZE = new RegExp(`^var\\((${TOKENS.join("|")})\\)$`);
const WEIGHT = /^(400|600|700)$/;
// Lettering inside a drawing is sized in the drawing's own units.
const DRAWN = /^(\.staff \.[\w-]+-mark|\.lab-visual-(label|value|small)|\.lab-(pitch-cents|spectrum-missing)|\.lab-string text|\.(piano-kb|sing-guide|card-picture|picture-icon) (text|\.music-glyph-sign)|\.(csp|prs)-[\w-]+)$/;

/** Every innermost rule but those for drawings, as its selector and its [property, value] pairs. */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  declarations: body.split(";").map((d) => d.split(/:(.*)/s).map((s) => s?.trim())).filter(([, value]) => value),
})).filter(({ selector }) => !selector.split(/\s*,\s*/).every((s) => DRAWN.test(s)));

const selectorsWith = (test) => rules.filter(({ declarations }) => declarations.some(([p, v]) => test(p, v))).map((r) => r.selector);

// The shorthand would need its size and weight picked apart to be checked.
const offScale = (property, value) => (property === "font-size" && !SIZE.test(value))
  || (property === "font-weight" && !WEIGHT.test(value))
  || (property === "font" && value !== "inherit");

describe("the type scale", () => {
  it("has the seven text styles and the large numeral", () => {
    expect(TOKENS).toEqual(["numeral", "display", "title", "question", "heading", "body", "small", "label"].map((t) => `--text-${t}`));
  });

  it("gives every rule in styles.css its text size and weight", () => {
    // The root sets what 1rem is.
    expect(selectorsWith(offScale)).toEqual([':root, [data-theme="light"]']);
  });

  it("sets capitals in one shared rule, and monospace only for code", () => {
    expect(selectorsWith((p, v) => p === "text-transform" && v === "uppercase")).toHaveLength(1);
    expect(selectorsWith((p, v) => p === "font-family" && /monospace|--font-utility/.test(v))).toEqual(["code"]);
  });

  it("is not bypassed by a size or weight set in the JavaScript or the page", () => {
    const off = [...shipped, "index.html"].flatMap((file) => read(file).split("\n").flatMap((line, i) => {
      // A music sign is scaled to the words it sits among.
      const set = line.replace("font-size:${+(SIGN_EM * size).toFixed(3)}em", "")
        .match(/\bfont-(size|weight)\b|\bfont(Size|Weight)\b|\.style\.font\b|[;"'`]\s*font\s*:/);
      return set ? [`${file}:${i + 1} ${set[0]}`] : [];
    }));
    expect(off).toEqual([]);
  });
});
