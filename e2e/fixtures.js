// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test as base, expect } from "@playwright/test";
import content from "../src/content/index.js";
import srs from "../src/core/srs.js";
import storage from "../src/core/storage.js";
import topics from "../src/core/topics.js";
import trends from "../src/core/trends.js";
import { installBoundary } from "./boundary.js";

/** A saved state for a learner who has picked grade 4, with sound on. */
export function learner(overrides = {}) {
  return {
    stateVersion: storage.CURRENT_VERSION,
    srs: {},
    totalAnswered: 0,
    ...overrides,
    settings: { grade: 4, gradeChosen: true, sound: true, theme: "light", ...overrides.settings },
  };
}

const WEAK = { ...srs.defaultCard(), box: 1, seen: 6, correct: 2, lapses: 4, avgMs: 1500, lastSeen: 0, dueAt: 0, evidence: 6, earned: 2 };

/** Results in Grade 4 theory for the last few weeks, the latest from only a few answers. */
function weeklyResults() {
  const week = (ago, answers, right) => [srs.dayKey(trends.weekStart(Date.now(), -ago)),
    { [trends.gradeKey("written", 4)]: { answers, evidence: answers, earned: right, secureBefore: 1, secure: 2 } }];
  return Object.fromEntries([week(5, 30, 18), week(3, 24, 20), week(0, 3, 2)]);
}

/** A learner who has practised every skill; `card(i, id)` overrides parts of the weak, due card each one gets. */
export function practisedLearner({ card = () => ({}), ...overrides } = {}) {
  const objectives = topics.list(content).flatMap((t) => t.objectives || []);
  return learner({ srs: Object.fromEntries(objectives.map((o, i) => [o.id, { ...WEAK, ...card(i, o.id) }])), totalAnswered: 600, weeklyResults: weeklyResults(), ...overrides });
}

/**
 * Writes `entries` to localStorage before the app first loads. Later loads in
 * the same tab (a reload, an offline reopen) keep whatever the app saved.
 */
export function seedStorage(page, entries) {
  return page.addInitScript(([pairs, flag]) => {
    if (sessionStorage.getItem(flag)) return;
    pairs.forEach(([key, value]) => localStorage.setItem(key, value));
    sessionStorage.setItem(flag, "1");
  }, [Object.entries(entries), "e2e-seeded:" + Object.keys(entries).join(",")]);
}

export const test = base.extend({
  // Saved progress written before the app loads; null starts a first visit.
  savedState: [learner(), { option: true }],

  page: async ({ page, savedState }, use) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // A refused GitHub call is logged by the browser itself; the app reports it.
    page.on("console", (m) => {
      if (m.type() === "error" && !m.location().url.startsWith("https://api.github.com/")) errors.push(m.text());
    });
    await page.addInitScript(installBoundary);
    if (savedState) await seedStorage(page, { [storage.KEY]: JSON.stringify(savedState) });
    await use(page);
    expect(errors, "uncaught page errors").toEqual([]);
  },
});

export { expect };

// One reference section for each layout, with and without signs.
const layouts = new Map(content.reference.map((s) => {
  const signs = !!s.glyphs || (s.items || []).some((item) => item.glyph);
  return [`${s.type} ${signs}`, s.id];
}));

const TABS = ["home", "learn", "aural", "exams", "explore", "play", "progress", "data", "reference", "placement", "mock", "aural-test", "credits", "about"];
/** Every kind of page, by hash. */
export const ROUTES = [
  ...TABS,
  ...content.grades.map((g) => `learn/${g.topics[0].id}`),
  ...content.auralGrades.map((g) => `aural/${g.topics[0].id}`),
  `teach/${content.grades[0].opening.id}`,
  `teach/${content.grades[0].topics[0].id}`,
  ...content.explainers.map((e) => `explore/${e.id}`),
  "play/finish-tune",
  "play/call-response",
  "play/chords-in-key",
  "play/find-interval",
  "play/mystery-piece",
  "play/scales-chords",
  "play/sing-in-tune",
  ...[...layouts.values()].map((id) => `reference/${id}`),
  "reference/all",
  "reference/grade-4.glance",
  "reference/grade-6.glance",
  "reference/grade-4.keys",
  "reference/grade-4.signs",
];

/** Opens the app at `hash` and waits for the view to render. */
export async function open(page, hash = "") {
  await page.goto(hash ? "/#" + hash : "/");
  // index.html has a heading of its own, for a browser that cannot run the app.
  await expect(page.locator("#main .boot-fallback")).toHaveCount(0);
  await expect(page.locator("#main h1, #main h2").first()).toBeVisible();
}

/** Moves an open app to another page, once the new view has replaced the old. */
export async function visit(page, route) {
  await page.evaluate((hash) => new Promise((resolve) => {
    if (location.hash === "#" + hash) resolve();
    addEventListener("hashchange", () => requestAnimationFrame(() => resolve()), { once: true });
    location.hash = hash;
  }), route);
  await expect(page.locator("#main h1").first()).toBeVisible();
}

export const goTab = (page, tab) => page.locator(`header.appbar [data-tab="${tab}"]`).click();
export const goHome = (page) => goTab(page, "home");

/** A play button in the view, by its label without the ▶ every one carries. */
export const playButton = (page, label) => page.locator("#main").getByRole("button", { name: "▶ " + label, exact: true });

/** Opens a topic's lesson under `section` (learn or aural) and starts practising it. */
export async function practise(page, section, topicId) {
  await open(page, `${section}/${topicId}`);
  await page.getByRole("button", { name: "Practise this topic" }).click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
}

/** The sight-singing panel of a grade 4 sight-singing question, with the mic failing as `micMode` says. */
export async function openSightSinging(page, micMode = "ok") {
  await page.addInitScript((mode) => { window.__e2e.mic.mode = mode; }, micMode);
  await practise(page, "aural", "g4-aural-sight-sing");
  const panel = page.locator("#main .mic-sequence-panel");
  return {
    panel,
    status: panel.locator("> .mic-status"),
    result: panel.locator("> .mic-seq-result"),
    start: () => panel.getByRole("button", { name: /Start singing/ }).click(),
  };
}

export const savedProgress = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storage.KEY);

export const audioState = (page) => page.evaluate(() => ({
  starts: window.__e2e.audio.starts(),
  pending: window.__e2e.audio.pending(),
}));

export const mic = (page) => page.evaluate(() => ({
  requests: window.__e2e.mic.requests,
  liveTracks: window.__e2e.mic.liveTracks(),
}));

export const sing = (page, hz) => page.evaluate((f) => window.__e2e.mic.sing(f), hz);
export const hush = (page) => page.evaluate(() => window.__e2e.mic.silence());

/** Starts a mock paper from its landing page. */
export async function startMock(page) {
  await open(page, "mock");
  await page.getByRole("button", { name: /^Start/ }).first().click();
}

/** Moves on through a mock paper until `target` shows. */
export async function mockUntil(page, target) {
  const next = page.locator("#main .mock-next");
  // The overview, after the last question, has no next button.
  while (!(await target.count()) && await next.count()) await next.click();
  await expect(target.first()).toBeVisible();
}

/**
 * Checks that all the text now on the page is drawn at a size and weight on the
 * type scale. test/type-scale.test.js reads the stylesheet; this also sees what
 * the browser's own styles do, such as making bold inside semibold heavier.
 */
export async function expectOnScale(page, where) {
  const off = await page.evaluate(() => {
    const names = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
      .flatMap((rule) => (rule instanceof CSSStyleRule ? [...rule.style] : [])).filter((name) => name.startsWith("--text-"));
    const probe = document.body.appendChild(document.createElement("span"));
    const sizes = new Set(names.map((name) => {
      probe.style.fontSize = `var(${name})`;
      return getComputedStyle(probe).fontSize;
    }));
    probe.remove();

    const found = new Set();
    let judged = 0;
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const shown = [...document.querySelectorAll("input:not([type=checkbox], [type=range]), select, textarea")];
    while (texts.nextNode()) if (texts.currentNode.textContent.trim()) shown.push(texts.currentNode.parentElement);
    for (const el of shown) {
      // Drawings have their own units, and a music sign is scaled to its words.
      if (!el.getClientRects().length || el.closest("svg, .music-glyph")) continue;
      judged++;
      const { fontSize, fontWeight } = getComputedStyle(el);
      if (!sizes.has(fontSize) || !["400", "600", "700"].includes(fontWeight)) {
        found.add(`${fontSize} at ${fontWeight}: ${el.outerHTML.slice(0, 100)}`);
      }
    }
    return judged && sizes.size > 1 ? [...found] : ["no text was judged"];
  });
  expect(off, where).toEqual([]);
}

/** Checks that no two buttons side by side, or one above the other, touch. */
export async function expectButtonsApart(page, where) {
  const touching = await page.evaluate(() => [...document.querySelectorAll("#main .btn + .btn")].flatMap((el) => {
    const [a, b] = [el.previousElementSibling, el].map((n) => n.getBoundingClientRect());
    if (!a.width || !b.width) return [];
    const gap = Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
    return gap < 6 ? [`${el.previousElementSibling.textContent} | ${el.textContent}: ${gap}px`] : [];
  }));
  expect(touching, `buttons that touch: ${where}`).toEqual([]);
}

/** Waits until nothing the app scheduled is still sounding or due to sound. */
export async function expectSilence(page) {
  await expect.poll(async () => (await audioState(page)).pending, { timeout: 2000 }).toBe(0);
}

/**
 * Answers whatever the quiz shows (its first choice, "I don't know" on a
 * staff or performed answer) and moves on, until the session summary.
 * Resolves to the number of questions answered.
 */
export async function finishSession(page) {
  const main = page.locator("#main");
  const answer = main.locator(".choice:not(:disabled), .idk-btn:not(:disabled), .mic-self-report button:not(:disabled)").first();
  for (let answered = 0; answered < 60; answered++) {
    if (await main.locator(".finish-card").count()) return answered;
    const folded = main.locator(".mic-self-report:not([open]) > summary");
    if (await folded.count()) await folded.click();
    await answer.click();
    const giveUp = main.locator(".idk-btn:not(:disabled)", { hasText: "Show me the answer" });
    if (await giveUp.count()) await giveUp.click();
    await main.locator(".btn").last().click();
  }
  throw new Error("The session did not finish within 60 questions");
}
