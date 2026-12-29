// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, learner, open, test } from "./fixtures.js";

test.use({ savedState: learner({ settings: { grade: 6 } }), viewport: { width: 390, height: 844 } });

test("a chord is written in four parts by tapping, marked, and shown with an answer", async ({ page }) => {
  await open(page, "learn/g6-part-writing");
  await page.locator("#main").getByRole("button", { name: /Write one chord in four parts/ }).click();
  const slot = (part) => page.locator(`#main .part-slot[data-part="${part}"]`);
  await expect(slot(3)).toHaveAttribute("aria-label", "Soprano, chord 1: empty");

  const stave = page.locator("#main .part-editor .staff");
  await stave.scrollIntoViewIfNeeded();
  const [box, high, low] = await Promise.all([stave.boundingBox(), slot(3).boundingBox(), slot(2).boundingBox()]);
  const x = high.x + high.width / 2 - box.x;
  const between = (share) => high.y + high.height / 2 + share * (low.y - high.y) - box.y;
  await stave.click({ position: { x, y: between(0.75) } });
  await stave.click({ position: { x, y: between(0.35) } });
  await expect(slot(3)).toHaveAttribute("aria-label", /: [A-G]/);
  await expect(slot(2)).toHaveAttribute("aria-label", /: [A-G]/);

  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.locator("#main .retry-hint")).toContainText("1 note is still to write");
  await expect(slot(1)).toHaveAttribute("aria-label", /nothing written yet/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hint.png`, fullPage: true });
  await page.getByRole("button", { name: "Show me the answer" }).click();
  await expect(page.locator("#main .reveal svg").first()).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/reveal.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for (const [editor, topic, skill, setsGrade] of [["four-part", "g6-part-writing", /Write one chord in four parts/, 6], ["one-stave", "g4-triads", /Write primary triads/, 4]]) {
  test.describe(`the buttons of the ${editor} editor`, () => {
    test.use({ savedState: learner({ settings: { grade: setsGrade } }) });
    for (const width of [390, 700]) {
      test(`each take a tap on their own middle at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await open(page, `learn/${topic}`);
        await page.locator("#main").getByRole("button", { name: skill }).first().click();
        const buttons = page.locator("#main .staff-editor-btn");
        await expect(buttons.locator(".music-glyph").first()).toBeVisible();
        await expect(page.locator("html.music-font")).toHaveCount(1);
        const covered = await buttons.evaluateAll((list) => list.filter((b) => {
          b.scrollIntoView({ block: "center", behavior: "instant" });
          const { x, y, width: w, height: h } = b.getBoundingClientRect();
          return !b.contains(document.elementFromPoint(x + w / 2, y + h / 2));
        }).map((b) => b.getAttribute("aria-label")));
        expect(covered).toEqual([]);
      });
    }
  });
}

for (const [width, lines] of [[390, 2], [820, 1]]) {
  test(`a four-bar bass takes ${lines} line${lines > 1 ? "s" : ""} at ${width}px, and is written for voices or keyboard`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1100 });
    await open(page, "learn/g6-part-writing");
    await page.locator("#main").getByRole("button", { name: /four-bar bass/ }).click();
    const staves = page.locator("#main .part-editor .staff");
    await expect(staves).toHaveCount(lines);
    const keyboard = page.getByRole("button", { name: "Write for keyboard" });
    // Layout can fall a fraction of a pixel short of a whole number.
    expect(Math.round((await keyboard.boundingBox()).height)).toBeGreaterThanOrEqual(44);
    await keyboard.click();
    const slot = (part) => page.locator(`#main .part-slot[data-part="${part}"]`).last();
    await expect(slot(3)).toHaveAttribute("aria-label", /^Top part, chord \d \(bar 4\): empty$/);
    // Taps on the last chord, which is on the last line, between its boxes.
    const last = staves.last();
    await last.scrollIntoViewIfNeeded();
    const [box, high, low] = await Promise.all([last.boundingBox(), slot(3).boundingBox(), slot(1).boundingBox()]);
    const x = high.x + high.width / 2 - box.x;
    await last.click({ position: { x, y: (high.y + low.y + high.height) / 2 - box.y } });
    await page.getByRole("button", { name: "Move up a line or space" }).click();
    await expect(slot(2)).toHaveAttribute("aria-label", /^Middle part, chord \d \(bar 4\): [A-G]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
