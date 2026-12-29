// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, open, test } from "./fixtures.js";

// Only a real browser measures text, which is what places a label.
test("a long label over the last note ends inside its stave", async ({ page }) => {
  await open(page);
  const { label, stave } = await page.evaluate(async () => {
    const { default: notation } = await import(/** @type {any} */ ("/src/notation.js"));
    await notation.load();
    const host = document.body.appendChild(document.createElement("div"));
    const text = "raised 7th";
    const notes = ["C", "D", "E", "F", "G"].map((letter) => ({ letter, accidental: 0, octave: 5 }));
    notation.render(host, { clef: "treble", notes, brackets: [[4, 4, text]] });
    const right = (el) => el.getBoundingClientRect().right;
    return { label: right([...host.querySelectorAll("text")].find((t) => t.textContent === text)), stave: right(host.querySelector("svg")) };
  });
  expect(label).toBeLessThanOrEqual(stave);
});
