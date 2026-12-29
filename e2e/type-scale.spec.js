// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test, expect, expectButtonsApart, expectOnScale, open, practisedLearner, ROUTES, visit } from "./fixtures.js";

// contrast.spec.js makes the same check in each state of a question, a paper
// and an aural test; here it is every page, at each size of screen.
test.use({ contextOptions: { reducedMotion: "reduce" } });

test.describe("with progress", () => {
  test.use({ savedState: practisedLearner() });

  for (const width of [390, 820, 1280]) {
    test(`text sizes and gaps between buttons on every kind of page, ${width}px wide`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      await page.locator("#settings-toggle").click();
      await expectOnScale(page, "the settings menu");
      for (const route of ROUTES) {
        await visit(page, route);
        await expectOnScale(page, route);
        await expectButtonsApart(page, route);
        const spill = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(spill, `${route} scrolls sideways`).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("on a first visit", () => {
  test.use({ savedState: null });
  test("text sizes on the welcome page", async ({ page }) => {
    await open(page);
    await expectOnScale(page, "welcome");
  });
});
