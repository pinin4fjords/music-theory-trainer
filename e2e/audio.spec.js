// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test, expect, open, goHome, playButton, practise, audioState, mic, expectSilence, learner } from "./fixtures.js";

const C_MAJOR_SCALE_NOTES = 8;
const TRIAD_NOTES = 3;

const pianoReady = (page) => page.evaluate(() => {
  const piano = window._piano_salamander;
  return !!(window.WebAudioFontPlayer && piano && piano.layers.every(({ zones }) => zones.every((z) => !!z.buffer)));
});

/** Collects requests for the lazily loaded player and piano. */
function watchSoundfont(page) {
  const urls = [];
  page.on("request", (r) => { if (/vendor\/(webaudiofont-player|piano-salamander)\.js$/.test(r.url())) urls.push(r.url()); });
  return urls;
}

test.describe("sampled piano", () => {
  test("loads the soundfont only when sound is first needed, then plays on it", async ({ page }) => {
    const soundfont = watchSoundfont(page);
    await open(page, "play/scales-chords");
    expect(soundfont).toEqual([]);
    expect(await page.evaluate(() => typeof window.WebAudioFontPlayer)).toBe("undefined");

    await playButton(page, "Play").click();
    await expect.poll(() => pianoReady(page), { timeout: 15000 }).toBe(true);
    expect(soundfont).toHaveLength(2);

    // The press came before the samples decoded; it sounds once they have.
    await expect.poll(async () => (await audioState(page)).starts).toBe(C_MAJOR_SCALE_NOTES);
    const contexts = await page.evaluate(() => window.__e2e.audio.contexts());
    expect(contexts.some((c) => c.state === "running")).toBe(true);
  });

  test("schedules every note of a chord to start together", async ({ page }) => {
    await open(page, "play/scales-chords");
    await page.getByRole("button", { name: "Triad", exact: true }).click();
    await playButton(page, "Play chord").click();
    await expect.poll(() => pianoReady(page), { timeout: 15000 }).toBe(true);
    await expect.poll(async () => (await audioState(page)).starts).toBe(TRIAD_NOTES);
    const starts = await page.evaluate(() => window.__e2e.audio.startTimes());
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(0.005);
  });
});

test.describe("other instruments", () => {
  const instrumentsAsked = (page) => {
    const names = [];
    page.on("request", (r) => { const [, name] = /vendor\/instruments\/([\w-]+)-fluidr3\.js$/.exec(r.url()) || []; if (name) names.push(name); });
    return names;
  };

  test("are each fetched when first played, and never before", async ({ page }) => {
    const asked = instrumentsAsked(page);
    await open(page, "learn/g4-instruments");
    expect(asked).toEqual([]);
    await page.getByRole("button", { name: "Clarinet: hear a tune" }).click();
    await expect.poll(async () => (await audioState(page)).starts, { timeout: 15000 }).toBeGreaterThan(0);
    expect(asked).toEqual(["clarinet"]);
  });

  test("a four-part example has one for each voice", async ({ page }) => {
    const asked = instrumentsAsked(page);
    await open(page, "learn/g6-part-writing");
    await page.getByRole("button", { name: /^Hear it: G major's chord I\./ }).click();
    await expect.poll(async () => (await audioState(page)).starts, { timeout: 15000 }).toBe(4);
    expect(asked.sort()).toEqual(["bassoon", "clarinet", "horn", "oboe"]);
  });

  test("the piano plays the part of one that can't be fetched, which is asked for again next time", async ({ page }) => {
    await page.route(/instruments\/tuba-fluidr3/, (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
    await open(page, "learn/g4-instruments");
    await page.getByRole("button", { name: "Tuba: hear a tune" }).click();
    await expect.poll(async () => (await audioState(page)).starts, { timeout: 20000 }).toBeGreaterThan(0);
    await page.unrouteAll();
    const asked = instrumentsAsked(page);
    await page.getByRole("button", { name: "Tuba: hear a tune" }).click();
    await expect.poll(() => asked).toEqual(["tuba"]);
  });
});

test.describe("with sound off", () => {
  test.use({ savedState: learner({ settings: { sound: false } }) });

  test("a play button neither sounds nor downloads the soundfont", async ({ page }) => {
    const soundfont = watchSoundfont(page);
    await open(page, "play/scales-chords");
    await playButton(page, "Play").click();
    await page.waitForTimeout(500);
    expect(soundfont).toEqual([]);
    expect((await audioState(page)).starts).toBe(0);
  });

  test("a listening question says sound is off and plays nothing", async ({ page }) => {
    await practise(page, "aural", "g4-aural-features");
    await expect(page.locator("#main .sound-off-note")).toContainText("Sound is off");
    await page.waitForTimeout(500);
    expect((await audioState(page)).starts).toBe(0);
  });
});

test.describe("silencing", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "play/scales-chords");
    await playButton(page, "Play").click();
    await expect.poll(() => pianoReady(page), { timeout: 15000 }).toBe(true);
  });

  test("replaying a question cancels the sound still playing", async ({ page }) => {
    await practise(page, "aural", "g4-aural-features");
    const hear = page.getByRole("button", { name: "Replay the sound for this question" });
    await hear.click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);
    const before = (await audioState(page)).starts;
    await hear.click();
    await expect.poll(async () => (await audioState(page)).starts).toBeGreaterThan(before);
    expect(await page.evaluate((n) => window.__e2e.audio.pending(0, n), before), "sources left from the first hearing").toBe(0);
  });

  for (const [route, first, second] of [
    ["explore/modes", "C Ionian", "D Dorian"],
    ["explore/harmonic-series", "Play all eight in turn", "Hear the major triad (4:5:6)"],
  ]) {
    test(`${route}: a second sound stops the first`, async ({ page }) => {
      await open(page, route);
      const from = (await audioState(page)).starts;
      await page.getByRole("button", { name: first }).first().click();
      await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(1);
      const before = (await audioState(page)).starts;
      expect(before).toBeGreaterThan(from);
      await page.getByRole("button", { name: second }).first().click();
      await expect.poll(async () => (await audioState(page)).starts).toBeGreaterThan(before);
      expect(await page.evaluate((n) => window.__e2e.audio.pending(0, n), before), "sources left from the first sound").toBe(0);
    });
  }

  test("every line of a three-part phrase starts together, and all of them stop together", async ({ page }) => {
    await practise(page, "aural", "g8-aural-sing-echo-three-part");
    await page.getByText("Can't pick out the lowest line?").click();
    const from = (await audioState(page)).starts;
    await playButton(page, "All lines, evenly").click();
    await expect.poll(async () => (await audioState(page)).starts).toBeGreaterThan(from);
    const starts = (await page.evaluate(() => window.__e2e.audio.startTimes())).slice(from);
    expect(starts.length % 3).toBe(0);
    const chords = new Map();
    starts.forEach((t) => chords.set(t.toFixed(3), (chords.get(t.toFixed(3)) || 0) + 1));
    expect([...chords.values()].every((n) => n === 3), JSON.stringify([...chords])).toBe(true);

    const before = (await audioState(page)).starts;
    await playButton(page, "Lowest line alone").click();
    await expect.poll(async () => (await audioState(page)).starts).toBe(before + starts.length / 3);
    expect(await page.evaluate((n) => window.__e2e.audio.pending(0, n), before), "sources left from the full texture").toBe(0);
    await goHome(page);
    await expectSilence(page);
  });

  test("leaving a view mid-phrase silences it and its later phases", async ({ page }) => {
    await practise(page, "aural", "g4-aural-memory");
    await page.getByRole("button", { name: /Hear & respond/ }).click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);

    await goHome(page);
    await expectSilence(page);
    const after = (await audioState(page)).starts;
    // Left alone, the second hearing starts and the mic opens within about 7 s.
    await page.waitForTimeout(10000);
    expect((await audioState(page)).starts).toBe(after);
    expect((await mic(page)).requests).toBe(0);
  });

  test("leaving a synthesised demo mid-sequence silences it", async ({ page }) => {
    await open(page, "explore/harmonic-series");
    await playButton(page, "Play all eight in turn").click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);
    await goHome(page);
    await expectSilence(page);
  });

  test("switching sound off silences what is playing and plays nothing more", async ({ page }) => {
    await open(page, "explore/harmonic-series");
    await playButton(page, "Play all eight in turn").click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);
    await page.locator("#settings-toggle").click();
    await page.locator("#sound-toggle").uncheck();
    await expectSilence(page);
    const after = (await audioState(page)).starts;
    await playButton(page, "Play all eight in turn").click();
    await page.waitForTimeout(300);
    expect((await audioState(page)).starts).toBe(after);
  });
});
