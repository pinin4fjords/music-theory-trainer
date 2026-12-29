// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import cardPictures from "../src/ui/card-pictures.js";
import notation from "../src/notation.js";
import { bootApp, main } from "./app-harness.js";

function cards(view) {
  bootApp({ state: { stateVersion: 4, srs: {}, settings: { grade: 1, gradeChosen: true } } }).router.navigate(view);
  return [...main().querySelectorAll(".grid > button")];
}

describe("card pictures", () => {
  it("gives every Explainers and Playground card a picture of its own, with none left over", () => {
    const pictures = [...cards("explore"), ...cards("play")].map((card) => {
      const picture = card.querySelector("svg.card-picture");
      expect(picture, card.textContent).not.toBeNull();
      expect(picture.getAttribute("aria-hidden")).toBe("true");
      expect(picture.outerHTML).not.toMatch(/NaN|undefined/);
      return picture.innerHTML;
    });
    expect(new Set(pictures).size).toBe(pictures.length);
    expect(cardPictures.ids()).toHaveLength(pictures.length);
  });
});

describe("the printed keyboard", () => {
  it("centres each black key on the join between two white keys", () => {
    const svg = document.createElement("div");
    svg.innerHTML = notation.keyboardHTML([]);
    const keys = [...svg.querySelectorAll("rect")].map((r) => ({ x: Number(r.getAttribute("x")), width: Number(r.getAttribute("width")) }));
    const white = keys.slice(0, 8), black = keys.slice(8);
    const joins = [0, 1, 3, 4, 5].map((i) => (white[i].x + white[i].width + white[i + 1].x) / 2);
    expect(black.map((k) => k.x + k.width / 2)).toEqual(joins);
  });
});
