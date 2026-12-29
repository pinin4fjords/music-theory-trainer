// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Retakes the screenshots in docs/images/ that README.md shows.
 *
 * Runs the app in Chromium for a made-up Grade 3 learner. The clock and
 * Math.random are fixed, so a retake shows the same questions.
 * Needs `npx playwright install chromium` once.
 * Usage: npm run screenshots [-- <output folder>]
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import content from "../src/content/index.js";
import srs from "../src/core/srs.js";
import storage from "../src/core/storage.js";
import { learner, open, practise, seedStorage, startMock } from "../e2e/fixtures.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.argv[2] || path.join(root, "docs", "images"));
const PORT = 4174;
const NOW = new Date(2026, 2, 14, 17, 30).getTime();
const GRADE = 3;

const card = (box, seen, correct, daysAgo, dueInDays) => ({
  ...srs.defaultCard(), box, seen, correct, evidence: seen, earned: correct, lapses: seen - correct,
  avgMs: 9000, lastSeen: NOW - daysAgo * srs.DAY, dueAt: NOW + dueInDays * srs.DAY,
});
const SECURE = card(5, 9, 8, 3, 12);
const LEARNING = card(2, 4, 3, 1, 2);
const WEAK = card(1, 5, 2, 2, -1);

/** Secure below the learner's grade, part-way through it, and new above it. */
function progress(grades) {
  const cards = {};
  for (const { grade, topics } of grades) {
    const objectives = topics.flatMap((t) => t.objectives || []);
    objectives.forEach((o, i) => {
      if (grade < GRADE) cards[o.id] = i % 6 === 4 ? LEARNING : SECURE;
      else if (grade === GRADE && i % 3 !== 2) cards[o.id] = [SECURE, LEARNING, SECURE, WEAK][i % 4];
    });
  }
  return cards;
}

const savedState = learner({
  srs: { ...progress(content.grades), ...progress(content.auralGrades) },
  totalAnswered: 412, streak: 6, bestStreak: 11, daysPracticed: 34,
  lastDay: srs.dayKey(NOW - srs.DAY),
  practiceDays: [1, 2, 3, 4, 5, 6, 8, 9, 11].map((n) => srs.dayKey(NOW - n * srs.DAY)),
  settings: { grade: GRADE },
});

const LAPTOP = { width: 1180, height: 760 };
const PHONE = { width: 390, height: 844 };

const main = (page) => page.locator("#main");
const staff = (page) => main(page).locator(".staff svg, .staff-editor svg").first().waitFor();
/** Scrolls until `target` sits just below the sticky header and any section tabs. */
const alignTop = (target) => target.evaluate((el) => {
  const bars = [...document.querySelectorAll("header.appbar, nav.subtabs")].filter((bar) => bar.offsetHeight);
  const covered = bars.reduce((sum, bar) => sum + bar.offsetHeight, 0);
  window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - covered - 12, behavior: "instant" });
});

// The shots of a question look for the words its alt text in README.md describes,
// so a retake that draws another question fails: update both together. `draw` is
// the value Math.random gives, which decides the question.

const SHOTS = [
  { name: "home", view: LAPTOP, go: (page) => open(page) },
  { name: "home-phone", view: PHONE, go: (page) => open(page) },
  {
    name: "feedback", view: { width: 1180, height: 900 },
    async go(page) {
      await practise(page, "learn", "g3-keys");
      await staff(page);
      await main(page).locator(".choice", { hasText: /C.? minor/ }).click();
      await main(page).getByText("Not quite.").waitFor();
    },
  },
  {
    name: "real-music", view: { width: 1180, height: 560 }, draw: 0.2,
    async go(page) {
      await practise(page, "learn", "g3-melody");
      await staff(page);
      await main(page).getByText("from a real piece").waitFor();
      await main(page).getByText("Name the last note of bar 3.").waitFor();
    },
  },
  {
    name: "circle-of-fifths", view: LAPTOP,
    async go(page) {
      await open(page, "explore/circle-of-fifths");
      await main(page).locator(".cof-key", { hasText: /^D$/ }).click();
      await alignTop(main(page).locator(".card", { has: page.locator(".cof-wheel") }));
    },
  },
  {
    name: "mock-paper", view: { width: 1180, height: 700 }, draw: 0.46,
    async go(page) {
      await startMock(page);
      await staff(page);
      await main(page).getByText("Beam these notes correctly for 9/8").waitFor();
    },
  },
  {
    name: "progress", view: LAPTOP,
    async go(page) {
      await open(page, "progress");
      await alignTop(main(page).locator(".stats-row").first());
    },
  },
];

const server = spawn(process.execPath, [path.join(root, "scripts", "serve.mjs"), String(PORT)], { stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const [started] = await Promise.race([once(server.stdout, "data"), once(server, "exit").then(() => [null])]);
  if (!started) throw new Error(`Could not serve the app on port ${PORT}`);
  browser = await chromium.launch();
  await fs.mkdir(OUT, { recursive: true });
  await Promise.all(SHOTS.map(async ({ name, view, draw = 0.4, go }) => {
    const page = await browser.newPage({
      baseURL: `http://127.0.0.1:${PORT}/`, viewport: view, deviceScaleFactor: 1.5,
      reducedMotion: "reduce", serviceWorkers: "block",
    });
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(NOW);
    await page.addInitScript((value) => { Math.random = () => value; }, draw);
    await seedStorage(page, { [storage.KEY]: JSON.stringify(savedState) });
    await go(page);
    await page.locator(".audio-loading").waitFor({ state: "hidden" });
    const file = path.join(OUT, name + ".png");
    await page.screenshot({ path: file, animations: "disabled" });
    console.log(file);
  }));
} finally {
  await browser?.close();
  server.kill();
}
