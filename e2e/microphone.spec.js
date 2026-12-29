// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test, expect, expectButtonsApart, open, goHome, openSightSinging, mic, sing, hush, audioState } from "./fixtures.js";

const closedContexts = (page) => page.evaluate(() => window.__e2e.audio.contexts().filter((c) => c.state === "closed").length);

test.describe("microphone failures", () => {
  test("explains a blocked microphone and keeps self-report open", async ({ page }) => {
    const sight = await openSightSinging(page, "denied");
    await expect(page.locator("#main .mic-self-report button").first()).toBeHidden();
    await sight.start();
    await expect(sight.status).toContainText("Microphone blocked");
    await expect(sight.panel.getByRole("button", { name: /Start singing/ })).toBeEnabled();
    const selfReport = page.locator("#main .mic-self-report button").first();
    await expect(selfReport).toBeVisible();
    await expect(selfReport).toBeEnabled();
    expect((await mic(page)).liveTracks).toBe(0);
  });

  test("the aural test simulation checks the microphone before playing anything", async ({ page }) => {
    await page.addInitScript(() => { window.__e2e.mic.mode = "missing"; });
    await open(page, "aural-test");
    await page.getByRole("button", { name: "Start the tests" }).click();
    await expect(page.locator("#main .aural-test-mic")).toContainText("No microphone was found");
    await expectButtonsApart(page, "after a failed microphone check");
    await page.getByRole("button", { name: "Start without the microphone" }).click();
    await expect(page.getByRole("heading", { name: "Sing or play the melody back" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Hear & respond/ })).toHaveCount(0);
    expect((await audioState(page)).starts).toBe(0);
    expect((await mic(page)).liveTracks).toBe(0);
  });

  test("explains a missing microphone", async ({ page }) => {
    const sight = await openSightSinging(page, "missing");
    await sight.start();
    await expect(sight.status).toContainText("No microphone found");
    expect((await mic(page)).liveTracks).toBe(0);
  });
});

test.describe("microphone takes", () => {
  test("a sung phrase followed by silence ends the take and releases the microphone", async ({ page }) => {
    const sight = await openSightSinging(page);
    await sight.start();
    await expect(sight.status).toContainText("Sing the whole phrase");
    expect((await mic(page)).liveTracks).toBe(1);

    await sing(page, 261.63);
    await expect(sight.status).toHaveText("Singing…");
    await hush(page);
    await expect(sight.status).toContainText("Sing on if there is more");

    await expect(sight.result).toBeVisible({ timeout: 8000 });
    expect((await mic(page)).liveTracks).toBe(0);
    expect(await closedContexts(page), "the take's listening context").toBe(1);
  });

  test("a take can be ended without waiting for the silence", async ({ page }) => {
    const sight = await openSightSinging(page);
    const finished = sight.panel.locator("> .take-done");
    await expect(finished).toBeHidden();
    await sight.start();
    await sing(page, 261.63);
    await expect(sight.status).toHaveText("Singing…");
    await finished.click();
    await expect(sight.result).toBeVisible();
    await expect(finished).toBeHidden();
    expect((await mic(page)).liveTracks).toBe(0);
  });

  test("leaving the question mid-take closes the microphone and its audio graph", async ({ page }) => {
    const sight = await openSightSinging(page);
    await sight.start();
    await sing(page, 261.63);
    await expect(sight.status).toHaveText("Singing…");

    await goHome(page);
    expect((await mic(page)).liveTracks).toBe(0);
    await expect.poll(() => closedContexts(page)).toBe(1);
  });

  test("a take with nothing sung stops listening at the time limit", async ({ page }) => {
    test.slow();
    const sight = await openSightSinging(page);
    await sight.start();
    await expect(sight.status).toContainText("Sing the whole phrase");
    await expect(sight.result).toBeVisible({ timeout: 25000 });
    expect((await mic(page)).liveTracks).toBe(0);
  });
});
