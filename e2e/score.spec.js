// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, learner, open, test } from "./fixtures.js";

const shot = (page, name, fullPage = false) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage });

for (const grade of [6, 7, 8]) {
  test.describe(`a Grade ${grade} score`, () => {
    test.use({ savedState: learner({ settings: { grade } }) });
    for (const [width, height] of [[390, 844], [820, 1180], [1280, 900]]) {
      test(`is read, answered and judged at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await open(page, `learn/g${grade}-score`);
        await page.locator("#main").getByRole("button", { name: /Answer questions on a score|Practi[sc]e/ }).first().click();
        const music = page.locator("#main .extract-music");
        await expect(music.locator("svg").first()).toBeVisible();
        await page.getByRole("button", { name: "Dismiss" }).click();
        await music.evaluate((node) => node.scrollIntoView({ block: "start" }));
        const side = page.locator("#main .extract-side");
        await shot(page, `g${grade}-${width}`);
        await music.locator(".full-score").evaluate((node) => { node.scrollTop = node.scrollHeight; });
        await shot(page, `g${grade}-${width}-low`);
        const total = await side.locator(".extract-tab").count();
        for (let i = 1; i <= total; i += 1) {
          await side.locator(".extract-part .choices button").first().click();
          if (i < total) await side.getByRole("button", { name: /^Part \d of/ }).click();
        }
        const review = page.locator("#main .self-review");
        await review.locator("summary").click();
        await review.getByRole("checkbox").first().check();
        await shot(page, `g${grade}-${width}-end`, true);
        const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
        expect(await pageWidth()).toBeLessThanOrEqual(width);
        await expect(page.locator("#main .feedback .self-review")).toHaveCount(0);
      });
    }
  });
}

for (const theme of ["light", "dark"]) {
  test.describe(`a score answered wrongly, in the ${theme} theme`, () => {
    test.use({ savedState: learner({ settings: { grade: 8, theme, sessionLength: 5 } }) });
    test("can be looked back on without the page growing wider", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page, "learn/g8-score");
      await page.locator("#main").getByRole("button", { name: /Answer questions on a score|Practi[sc]e/ }).first().click();
      const main = page.locator("#main");
      for (let set = 0; set < 5; set += 1) {
        await expect(main.locator(".extract-music svg").first()).toBeVisible();
        const total = await main.locator(".extract-tab").count();
        for (let i = 1; i <= total; i += 1) {
          await main.locator(".extract-part").getByRole("button", { name: /I don.t know/ }).dispatchEvent("click");
          if (i < total) await main.getByRole("button", { name: /^Part \d of/ }).dispatchEvent("click");
        }
        await main.getByRole("button", { name: /^(Next|See|Finish)/ }).first().dispatchEvent("click");
      }
      await main.locator(".miss-review-item summary").first().click();
      await expect(main.locator(".miss-review-body .full-score svg").first()).toBeVisible();
      await expect(main.locator(".miss-review-body .self-review")).toBeVisible();
      await shot(page, `miss-${theme}`, true);
      const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
      expect(await pageWidth()).toBeLessThanOrEqual(390);
      await open(page, "progress");
      await expect(main.locator(".full-score svg").first()).toBeAttached();
      expect(await pageWidth()).toBeLessThanOrEqual(390);
      await shot(page, `progress-${theme}`, true);
    });
  });
}
