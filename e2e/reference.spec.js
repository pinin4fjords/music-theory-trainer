// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import content from "../src/content/index.js";
import { expect, open, test, visit } from "./fixtures.js";

test.use({ viewport: { width: 390, height: 844 } });

test("no Reference topic has to be scrolled sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, "reference/all");
  // Phones differ in their font, and this is about as wide as they come.
  await page.addStyleTag({ content: "#main * { font-family: Verdana, 'DejaVu Sans', sans-serif !important; }" });
  for (const { id } of content.reference) {
    await visit(page, `reference/${id}`);
    const wide = await page.evaluate(() => [...document.querySelectorAll("html, .ref-table-wrap, .ref-tiles")]
      .filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.className || el.tagName));
    expect(wide, id).toEqual([]);
  }
});

test("the signs a grade adds are one tap from the index and need no scrolling", async ({ page }) => {
  await open(page, "reference");
  await page.getByRole("button", { name: /^Signs/ }).click();
  await expect(page.getByRole("heading", { name: "New at Grade 4" })).toBeInViewport();
  const entry = page.locator(".ref-entry details").first();
  await expect(entry).toBeInViewport();
  await expect(entry.locator("p")).toBeHidden();
  await entry.locator("summary").click();
  await expect(entry.locator("p")).toBeVisible();
});
