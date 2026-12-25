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
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  });
}
