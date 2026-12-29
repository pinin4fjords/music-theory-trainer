// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test, expect, open, goHome, audioState, expectSilence } from "./fixtures.js";

const explainerIds = (page) => page.evaluate(async () => (await import("/src/content/index.js")).default.explainers.map((e) => e.id));

const setRange = (range, value) => range.evaluate((el, v) => {
  el.value = v;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}, value);

/**
 * Works every control on the page once: each range to its maximum, each select
 * to its last option, each checkbox toggled and each button pressed. Leaving
 * the page is not part of it.
 */
async function workControls(page) {
  const main = page.locator("#main .view");
  for (const range of await main.locator('input[type="range"]:visible').all()) {
    await setRange(range, await range.getAttribute("max"));
  }
  for (const select of await main.locator("select:visible").all()) {
    const values = await select.locator("option").evaluateAll((os) => os.map((o) => o.value));
    await select.selectOption(values[values.length - 1]);
  }
  for (const box of await main.locator('input[type="checkbox"]:visible').all()) await box.click();
  const buttons = main.locator("button:visible:not(.ghost)");
  const n = await buttons.count();
  for (let i = 0; i < n; i++) {
    const b = buttons.nth(i);
    if (await b.isVisible() && await b.isEnabled()) await b.click();
  }
}

test("every explainer and lab responds to its controls and falls silent when left", async ({ page }) => {
  test.slow();
  await open(page, "explore");
  const ids = await explainerIds(page);
  expect(ids.length).toBeGreaterThanOrEqual(10);
  for (const id of ids) {
    await open(page, "explore/" + id);
    const before = { html: await page.locator("#main .view").innerHTML(), starts: (await audioState(page)).starts };
    await workControls(page);
    const changed = await page.locator("#main .view").innerHTML() !== before.html;
    const sounded = (await audioState(page)).starts > before.starts;
    expect(changed || sounded, `${id} neither changed nor sounded`).toBe(true);
    await goHome(page);
    await expectSilence(page);
  }
});

test("a lab recalculates as a control moves and plays both tones it compares", async ({ page }) => {
  await open(page, "explore/consonance");
  const result = page.locator("#main .lab-result").first();
  await expect(result).toContainText("4 beats per second");
  const detuning = page.getByLabel("Second string too high by").first();
  await setRange(detuning, "0");
  await expect(result).toContainText("In tune");
  await setRange(detuning, "3");
  await expect(result).toContainText("3 beats per second");
  await page.locator("#main .lab-audio button").first().click();
  await expect.poll(async () => (await audioState(page)).starts).toBe(2);
  await setRange(detuning, "1");
  await expect(result).toContainText("1 beat per second");
  expect((await audioState(page)).starts, "the notes slide into tune, and do not start again").toBe(2);
});

for (const [route, button] of [
  ["play/finish-tune", "Hear the opening"],
  ["play/finish-tune", "Hear it with my ending"],
  ["play/sing-in-tune", "Hear it"],
  ["explore/build-triads", "Arpeggiate"],
]) {
  test(`${route} lights the notes as they sound: ${button}`, async ({ page }) => {
    await open(page, route);
    await page.locator("#main").getByRole("button", { name: `▶ ${button}` }).first().click();
    await expect(page.locator(".playing .sounded").first()).toBeAttached();
  });
}

test("a changed setting stops the music that no longer matches it", async ({ page }) => {
  await open(page, "explore/streaming");
  await page.locator("#main .lab-preset").last().click();
  await expect(page.locator(".playing .sounded").first()).toBeAttached();
  await page.locator("#main select").first().selectOption({ index: 1 });
  await expectSilence(page);
});

test("the circle of 5ths and the pitch ruler light with the sound, and clear after it", async ({ page }) => {
  await open(page, "explore/temperament");
  await page.getByRole("button", { name: "C, then B♯" }).click();
  await expect(page.locator(".playing .csp-arrival.sounded")).toBeAttached();
  await expect(page.locator(".playing")).toHaveCount(0);
  await open(page, "explore/harmonic-series");
  await page.getByRole("button", { name: "Hear 4, 5 and 6 together" }).click();
  await expect(page.locator(".playing .prs-dot.sounded")).toHaveCount(3);
  await expect(page.locator(".playing .staff-sounding.sounded")).toHaveCount(3);
});

test("the beats are counted above the music, and the tune stays unlit for just the beat", async ({ page }) => {
  await open(page, "explore/metre");
  const music = page.locator(".metre-music").first();
  await page.getByRole("button", { name: "Just the beat" }).click();
  await expect(music.locator(".beat.now b")).toHaveText("2");
  await expect(music.locator(".staff-sounding").first()).not.toHaveClass(/sounded/);
  await expect(music.locator(".sounded").first()).toBeAttached();
});

test("staves stay in line when one of them changes clef, even under a held note", async ({ page }) => {
  await open(page, "explore");
  const [upper, lower] = await page.evaluate(async () => {
    const notation = (await import("/src/notation.js")).default;
    await notation.load();
    const note = (letter, octave, extra = {}) => ({ letter, accidental: 0, octave, duration: "q", ...extra });
    const host = document.body.appendChild(document.createElement("div"));
    const { staves } = notation.render(host, { staves: [
      { clef: "treble", timeSignature: "2/4", barlines: [1, 2], notes: [note("C", 5), note("D", 5), note("E", 5, { duration: "h" }), note("C", 5, { duration: "h" })] },
      { clef: "bass", timeSignature: "2/4", barlines: [1, 3], notes: [note("C", 3), note("E", 4, { clef: "treble" }), note("G", 4), note("C", 3, { clef: "bass" }), note("C", 3, { duration: "h" })] },
    ] });
    host.remove();
    return staves.map(({ voices }) => voices[0].columnX);
  });
  [[0, 0], [1, 1], [2, 2], [3, 4]].forEach(([a, b]) => expect(Math.abs(upper[a] - lower[b])).toBeLessThan(2));
});

test("the count leaves the Close button clear in a lesson's explainer", async ({ page }) => {
  await open(page, "learn/g3-compound");
  await page.getByRole("button", { name: /Dig deeper: Bars and beats/ }).click();
  const panel = page.locator(".explainer-modal-panel");
  await panel.getByRole("button", { name: "6/8", exact: true }).click();
  await panel.locator(".metre-staves").first().evaluate((staves) => { const box = staves.closest(".explainer-modal-panel"); box.scrollTop += staves.getBoundingClientRect().top - box.getBoundingClientRect().top - 60; });
  const [close, count] = await Promise.all([".explainer-modal-close", ".beat-count >> nth=0"].map((sel) => panel.locator(sel).boundingBox()));
  expect(count.y).toBeGreaterThanOrEqual(close.y + close.height);
});
