// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, learner, open, test } from "./fixtures.js";

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const TASKS = [
  ["g7-composition", /Figure a bass/, "figures"], ["g7-composition", /Rewrite a passage/, "decoration"], ["g7-composition", /Continue a solo/, "solo"],
  ["g8-composition", /trio sonata/, "trio"], ["g8-composition", /keyboard piece/, "keyboard"], ["g8-composition", /twelve-bar/, "twelve"],
];

for (const [topic, name, id] of TASKS) {
  test.describe(id, () => {
    test.use({ savedState: learner({ settings: { grade: Number(topic[1]), theme: ["solo", "trio", "figures"].includes(id) ? "dark" : "light" } }) });
    for (const [width, height] of [[390, 844], [820, 1180], [1280, 900]]) {
      test(`can be written, checked and compared at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await open(page, `learn/${topic}`);
        await page.locator("#main").getByRole("button", { name }).click();
        const main = page.locator("#main");
        await expect(main.locator(".staff-editor:not([hidden]) svg").first()).toBeVisible();
        if (id !== "figures") {
          // The ring sits on the selected note.
          const [ring, note] = await Promise.all([".slot-ring", ".note-slot.active"].map((s) => main.locator(`.staff-editor:not([hidden]) ${s}`).boundingBox()));
          expect(Math.abs(ring.x + ring.width / 2 - note.x - note.width / 2)).toBeLessThan(6);
        }
        await shot(page, `w-${id}-${width}`);
        await main.getByRole("button", { name: "Check answer" }).click();
        await expect(main.locator(".retry-hint")).toBeVisible();
        if (id === "figures") await main.locator(".figure-choices button").first().click();
        else await main.getByRole("button", { name: "Move up a line or space" }).filter({ visible: true }).click();
        if (id === "keyboard") {
          const heads = main.locator(".staff-editor:not([hidden]) .note-slot:not(.fixed)");
          const before = await heads.count();
          await main.getByRole("button", { name: "Add a note to this chord" }).filter({ visible: true }).click();
          await expect(heads).toHaveCount(before + 1);
        }
        if (["trio", "keyboard"].includes(id)) {
          const second = main.locator(".score-editor-parts button").last();
          await second.click();
          await expect(second).toHaveAttribute("aria-pressed", "true");
          await expect(main.locator(".staff-editor:not([hidden])")).toHaveCount(1);
          await shot(page, `w-${id}-second-${width}`);
        }
        await main.getByRole("button", { name: /show me/i }).last().click();
        await expect(main.locator(".reveal .staff svg").first()).toBeVisible();
        await shot(page, `w-${id}-reveal-${width}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  });
}
