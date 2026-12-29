// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test, expect, open, goHome, savedProgress } from "./fixtures.js";

test("a grade intro is taught from Home, survives a reload and is never scored", async ({ page }) => {
  await open(page);
  const button = (name) => page.locator("#main").getByRole("button", { name });
  await button("Start the Grade 4 intro").click();
  await button(/^Start: /).click();
  await expect(page.locator("#main .lesson-example svg").first()).toBeVisible();
  await button("Try a question").click();
  await page.locator("#main .choice").first().click();
  const giveUp = button("Show me the answer");
  if (await giveUp.count()) await giveUp.click();
  await button("Finish the chapter").click();
  await button(/^Next chapter: /).click();
  await button("Skip the question").click();
  const step = await page.locator("#main h1").innerText();

  await page.reload();
  await expect(page.locator("#main h1")).toHaveText(step);

  await goHome(page);
  await expect(button("Continue the Grade 4 intro")).toBeVisible();
  const saved = await savedProgress(page);
  expect(Object.keys(saved.taught)).toHaveLength(2);
  expect(saved.srs).toEqual({});
  expect(saved.totalAnswered).toBe(0);
});

test("a piano's black keys are the dark ones in dark mode", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "teach/g1-first-steps");
  const keys = page.locator("#main .piano-kb rect");
  const lightness = (i) => keys.nth(i).evaluate((el) => getComputedStyle(el).fill.match(/\d+/g).slice(0, 3).reduce((sum, n) => sum + Number(n), 0));
  // The white keys are drawn first, and the second of them is not lit.
  expect(await lightness(8)).toBeLessThan(await lightness(1));
});
