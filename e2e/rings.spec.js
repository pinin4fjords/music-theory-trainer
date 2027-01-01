// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, learner, open, test } from "./fixtures.js";

const shot = (page, name) => process.env.SHOTS && page.screenshot({ animations: "disabled", path: `${process.env.SHOTS}/${name}.png` });

// Rings that are not centred on a notehead or rest when they mark one, or that are cut off by the edge of their stave.
const astray = (page) => page.evaluate(() => [...document.querySelectorAll("#main .staff-ring")].filter((ring) => {
  const svg = ring.closest("svg");
  const [at, page] = [ring, svg].map((el) => el.getBoundingClientRect());
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  const isOnOne = ring.tagName === "rect" && ring.getAttribute("width") === ring.getAttribute("height");
  const isCentred = [...svg.querySelectorAll(".vf-notehead")].some((head) => {
    const box = head.getBoundingClientRect();
    return x > box.left && x < box.right && y > box.top && y < box.bottom;
  });
  return (isOnOne && !isCentred) || at.left < page.left - 1 || at.right > page.right + 1 || at.top < page.top - 1 || at.bottom > page.bottom + 1;
}).map((ring) => ring.outerHTML));

const start = (page) => page.locator("#main").getByRole("button", { name: /^(Answer questions|Practi[sc]e)/ }).first().click();

for (const [grade, route, theme] of [[4, "learn/g4-passage", "light"], [5, "learn/g5-passage", "dark"], [7, "learn/g7-score", "light"], [8, "learn/g8-score", "dark"]]) {
  test.describe(`a Grade ${grade} extract in the ${theme} theme`, () => {
    test.use({ savedState: learner({ settings: { grade, theme, sound: false } }) });
    for (const [width, height] of [[390, 844], [820, 1180], [1280, 900]]) {
      test(`rings the answer to each part at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await open(page, route);
        await start(page);
        const side = page.locator("#main .extract-side");
        await expect(page.locator("#main .extract-music svg").first()).toBeVisible();
        const total = await side.locator(".extract-tab").count();
        let ringed = 0;
        for (let i = 1; i <= total; i += 1) {
          await expect(page.locator("#main .staff-ring")).toHaveCount(0);
          await side.locator(".extract-part .choices button").first().click();
          const hasKey = await page.locator("#main .extract-music .ring-key").count();
          expect((await page.locator("#main .staff-ring").count()) > 0).toBe(hasKey > 0);
          await shot(page, `g${grade}-${width}-${i}`);
          if (hasKey) {
            await expect(page.locator("#main .ring-key")).toBeInViewport({ ratio: 1 });
            // Pinned music taller than its room would hide its sound buttons.
            await expect.poll(() => page.evaluate(() => {
              const tall = (selector) => document.querySelector(selector).getBoundingClientRect().height;
              return tall("header.appbar") + tall("#main .extract-music") - innerHeight;
            })).toBeLessThanOrEqual(0);
          }
          expect(await astray(page), await side.innerText()).toEqual([]);
          ringed += hasKey;
          if (i < total) await side.getByRole("button", { name: /^Part \d+ of/ }).click();
        }
        expect(ringed).toBeGreaterThan(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  });
}

for (const [topic, theme] of [["g7-modulation", "light"], ["g6-devices", "dark"]]) {
  test.describe(`a question on its own in the ${theme} theme (${topic})`, () => {
    test.use({ savedState: learner({ settings: { grade: Number(topic[1]), theme, sound: false } }) });
    for (const [width, height] of [[390, 844], [820, 1180], [1280, 900]]) {
      test(`shows the ringed notes and their key together at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        const main = page.locator("#main");
        const ringed = main.locator(".reveal .ringed-copy");
        // Starts again until the first question is one with rings, and misses it.
        await expect(async () => {
          await open(page, `learn/${topic}`);
          await start(page);
          await main.locator(".choice").first().click({ timeout: 1000 });
          const giveUp = main.getByRole("button", { name: "Show me the answer" });
          if (await giveUp.isEnabled({ timeout: 300 }).catch(() => false)) await giveUp.click();
          await expect(ringed.locator(".staff-ring").first()).toBeVisible({ timeout: 1000 });
        }).toPass();
        await shot(page, `${topic}-${width}`);
        await expect(ringed).toBeInViewport({ ratio: 1 });
        await expect(ringed.locator(".ring-key")).toBeVisible();
        await expect(main.locator(".quiz-prompt .staff-ring")).toHaveCount(0);
        expect(await astray(page)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  });
}
