// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test, expect, open, mic, sing, hush } from "./fixtures.js";

test("a voice is followed from the wrong note to the right one, on a real detector", async ({ page }) => {
  await open(page, "play/sing-in-tune");
  await page.getByRole("button", { name: /then sing/ }).click();
  const status = page.locator("#main .sing-status");
  await expect(status).toHaveText("Sing G, in any octave.", { timeout: 15000 });
  expect((await mic(page)).liveTracks).toBe(1);
  await sing(page, 174.61);
  await expect(status).toHaveText("Go up about a tone.");
  await hush(page);
  await sing(page, 98);
  await expect(status).toContainText("You held it.", { timeout: 8000 });
  expect((await mic(page)).liveTracks).toBe(0);
});
