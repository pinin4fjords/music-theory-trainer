// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, learner, open, test } from "./fixtures.js";

test.use({ savedState: learner({ settings: { grade: 6 } }) });
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });

for (const [width, height] of [[390, 844], [820, 1180], [1280, 900]]) {
  test(`chords are chosen for an eight-bar melody at ${width}px, marked, and shown with an answer`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "learn/g6-harmony-write");
    await page.locator("#main").getByRole("button", { name: /eight-bar melody/ }).click();
    const slot = (i) => page.locator(`#main .chord-slot[data-at="${i}"]`);
    await expect(slot(0)).toHaveAttribute("aria-label", /^Chord 1, bar 1, under .*: empty$/);

    await slot(1).click();
    await page.getByRole("button", { name: /on the 5th degree/ }).click();
    await page.getByRole("button", { name: "First inversion" }).click();
    await expect(slot(1)).toHaveAttribute("aria-label", /: Vb$/);
    await slot(1).press("ArrowRight");
    await slot(2).press("1");
    await expect(slot(2)).toHaveAttribute("aria-label", /: [Ii]$/);
    await shot(page, `editor-${width}`);

    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.locator("#main .retry-hint")).toContainText("still to choose");
    await expect(slot(0)).toHaveAttribute("aria-label", /no chord yet/);
    await shot(page, `hint-${width}`);
    await page.getByRole("button", { name: "Show me the answer" }).click();
    await expect(page.locator("#main .reveal svg").first()).toBeVisible();
    await shot(page, `reveal-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const width of [390, 820, 1280]) {
  test(`a figured bass is written instead at ${width}px by tapping the stave, and marked`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await open(page, "learn/g6-harmony-write");
    await page.locator("#main").getByRole("button", { name: /eight-bar melody/ }).click();
    const way = page.getByRole("button", { name: "Answer with a figured bass" });
    expect(Math.round((await way.boundingBox()).height)).toBeGreaterThanOrEqual(44);
    await way.click();
    const slot = (i) => page.locator(`#main .chord-slot[data-at="${i}"]`);
    await expect(slot(0)).toHaveAttribute("aria-label", /: empty$/);

    const stave = page.locator("#main .chord-editor .staff").first();
    await stave.scrollIntoViewIfNeeded();
    // Under the first two boxes, on the lower stave.
    for (const i of [0, 1]) {
      const [box, above] = await Promise.all([stave.boundingBox(), slot(i).boundingBox()]);
      await stave.click({ position: { x: above.x + above.width / 2 - box.x, y: above.y + above.height + 30 - box.y } });
      await expect(slot(i)).toHaveAttribute("aria-label", /: bass [A-G].*, (no figures|figured 5 3)$/);
    }
    await page.locator("#main .figure-choices button").first().click();
    await expect(slot(1)).toHaveAttribute("aria-label", /, figured /);
    await shot(page, `bass-${width}`);
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.locator("#main .retry-hint")).toContainText("still to write");
    await shot(page, `bass-hint-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
