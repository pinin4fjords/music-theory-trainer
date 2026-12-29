// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import content from "../src/content/index.js";
import itemMemory from "../src/core/item-memory.js";
import practiceItems from "../src/core/practice-items.js";
import quizResume from "../src/core/quiz-resume.js";
import srs from "../src/core/srs.js";
import { test, expect, expectOnScale, open, learner, practisedLearner, openSightSinging, practise, finishSession, goHome, startMock, mockUntil, sing, hush, ROUTES, visit } from "./fixtures.js";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

// axe passes over every disabled control, but a settled answer is disabled and
// is there to be read, as is a button saying what is happening or has finished. Only buttons
// that cannot be used at the moment are left out, as WCAG 1.4.3 allows.
const INACTIVE_ACTIONS = `.btn:not(.describe-value, .btn-done, [aria-busy="true"]), .idk-btn, .audio-btn, .staff-editor-btn`;

// Marks drawn with CSS that say something by being seen: by their outline, or by their fill.
const OUTLINED = [
  ".pitch-zone", ".pitch-bar", ".clap-pulse", ".kb-key", ".skill-learning", ".skill-unseen", ".move-up-bar", ".progress-dots span", ".day i", ".trend-column.few",
  ".nt-bar", ".nt-dotted-bar", ".grade-select", ".pg-field select", ".lab-control select",
  "input:not([type=checkbox], [type=range], [type=file])", "textarea",
];
const FILLED = [".pitch-needle", ".skill-secure", ".move-up-bar i", ".trend-column:not(.few)", ".data-status-pulse", ".home-data-dot"];
// Parts of a drawing that would say as much if they were missing.
const DECORATION = ".lab-string-box, .lab-string-wave-echo, .csp-center";

/** Checks that the marks and drawn shapes now on the page stand out at 3:1 from the page behind them. */
async function expectMarksSeen(page, where) {
  const faint = () => page.evaluate(([outlined, filled, decoration]) => {
    const { shown, contrastOn } = /** @type {any} */ (window).look;
    const seen = [];
    const judge = (el, paints, opacity = 1) => {
      const ratios = paints.map(([css, alpha]) => contrastOn(el.parentElement, css, alpha * opacity)).filter(Boolean);
      if (ratios.length) seen.push([el, Math.max(...ratios)]);
    };

    for (const el of shown(outlined)) judge(el, [[getComputedStyle(el).borderLeftColor, 1]]);
    for (const el of shown(filled)) judge(el, [[getComputedStyle(el).backgroundColor, 1]]);
    for (const el of shown(".staff .fixed-note")) {
      judge(el, [[getComputedStyle(el.querySelector(".note-slot") || el).color, Number(getComputedStyle(el).opacity)]]);
    }
    for (const el of shown("svg :is(path, line, rect, circle, ellipse, polygon, polyline)")) {
      if (el.matches(decoration)) continue;
      let opacity = 1;
      for (let up = el; up.tagName !== "svg"; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
      const { fill, fillOpacity, stroke, strokeOpacity } = getComputedStyle(el);
      judge(el, [[fill, Number(fillOpacity)], [stroke, Number(strokeOpacity)]].filter(([paint]) => paint !== "none"), opacity);
    }
    return [...new Set(seen.filter(([, r]) => r < 3)
      .map(([el, r]) => `${r.toFixed(2)}:1, ${el.tagName.toLowerCase()} ${el.getAttribute("class") || el.outerHTML.slice(0, 90)}`))];
  }, [OUTLINED.join(), FILLED.join(), DECORATION]);
  // Asked again if need be, as a new stave is black until its colours are worked out.
  await expect.poll(faint, `marks too faint to see: ${where}`).toEqual([]);
}

/** Checks that the hint in each field now on the page reads at 4.5:1, as axe does not look at them. */
async function expectPlaceholdersSeen(page, where) {
  const faint = await page.evaluate(() => {
    const { shown, contrastOn } = /** @type {any} */ (window).look;
    return shown("[placeholder]").map((el) => {
      const { color, opacity } = getComputedStyle(el, "::placeholder");
      return [el, contrastOn(el, color, Number(opacity))];
    }).filter(([, r]) => r < 4.5).map(([el, r]) => `${r.toFixed(2)}:1, ${el.outerHTML.slice(0, 100)}`);
  });
  expect(faint, `placeholders too faint to read: ${where}`).toEqual([]);
}

/**
 * Puts what the checks need into the page: axe, `look` for measuring colours, and a copy of
 * each :hover rule, in place, for the class that whilePointedAt gives to everything.
 */
async function equip(page) {
  if (await page.evaluate(() => "look" in window)) return;
  await page.evaluate(axeSource);
  const hoverRules = await page.evaluate(() => {
    const { Color, flattenColors, getContrast } = /** @type {any} */ (window).axe.commons.color;
    const parse = (css) => { const c = new Color(); c.parseString(css); return c; };
    const paperOf = (el) => {
      const c = parse(getComputedStyle(el).backgroundColor);
      return c.alpha === 1 || !el.parentElement ? c : flattenColors(c, paperOf(el.parentElement));
    };
    /** @type {any} */ (window).look = {
      shown: (selector) => [...document.querySelectorAll(selector)]
        .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility === "visible"),
      // The contrast of a colour drawn on `el`, or 0 if it is transparent.
      contrastOn: (el, css, alpha) => {
        const ink = parse(css), paper = paperOf(el);
        ink.alpha *= alpha;
        return ink.alpha && getContrast(paper, flattenColors(ink, paper));
      },
      brighter: (css, by) => {
        const { red, green, blue, alpha } = parse(css);
        return `rgba(${[red, green, blue].map((c) => Math.min(255, c * by)).join()}, ${alpha})`;
      },
    };

    let copied = 0;
    const copy = (parent) => {
      for (let i = parent.cssRules.length - 1; i >= 0; i--) {
        const rule = parent.cssRules[i];
        if (rule instanceof CSSStyleRule && rule.selectorText.includes(":hover")) {
          parent.insertRule(rule.cssText.replaceAll(":hover", ".pointed-at"), i + 1);
          copied++;
        } else if (rule instanceof CSSMediaRule && matchMedia(rule.conditionText).matches) copy(rule);
      }
    };
    [...document.styleSheets].forEach(copy);
    return copied;
  });
  expect(hoverRules, "hover rules in force").toBeGreaterThan(0);
}

/** Runs `check` with everything on the page looking as it does with the pointer over it. */
async function whilePointedAt(page, check) {
  await page.evaluate(() => document.body.querySelectorAll("*").forEach((el) => el.classList.add("pointed-at")));
  await check();
  await page.evaluate(() => document.querySelectorAll(".pointed-at").forEach((el) => el.classList.remove("pointed-at")));
}

/** Checks that no two of these elements, found by selector, look the same once their colours are taken away. */
async function expectToldApart(page, selectors) {
  const looks = await page.evaluate((all) => all.map((selector) => {
    const el = document.querySelector(selector);
    if (!el) return `${selector} is not on the page`;
    const css = getComputedStyle(el);
    return ["backgroundImage", "boxShadow", "borderStyle", "borderWidth", "textDecorationLine", "width", "height"]
      .map((p) => css[p].replace(/(rgba?|color|oklab)\([^)]*\)/g, "")).concat(String(css.backgroundColor === "rgba(0, 0, 0, 0)")).join("|");
  }), selectors);
  expect(new Set(looks).size, `${selectors.join(" / ")}\n${looks.join("\n")}`).toBe(selectors.length);
}

/**
 * Checks the size and contrast of all the text now on the page, of the marks on it, and
 * of notes faded because they are given, with the pointer elsewhere and over each thing.
 * `where` names the page in a failure.
 */
async function expectReadable(page, where) {
  await expectOnScale(page, where);
  await equip(page);
  await expectPlaceholdersSeen(page, where);
  await expectContrast(page, where);
  await whilePointedAt(page, () => expectContrast(page, `${where}, pointed at`));
}

/**
 * Checks contrast as the page now looks. axe cannot judge text over a gradient, a picture or
 * another drawn shape, or a music-font glyph; those are not reported.
 */
async function expectContrast(page, where) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  await expectMarksSeen(page, where);
  const failures = await page.evaluate(async (inactive) => {
    const settled = [...document.querySelectorAll(":disabled")].filter((el) => !el.matches(inactive));
    const paint = (root, by) => [root, ...root.querySelectorAll("*")].map((el) => {
      const { color, backgroundColor, opacity } = getComputedStyle(el);
      const { brighter } = /** @type {any} */ (window).look;
      return { el, style: el.getAttribute("style"), painted: { color: brighter(color, by), backgroundColor: brighter(backgroundColor, by), opacity } };
    });
    const brightness = (el) => Number(getComputedStyle(el).filter.match(/^brightness\(([\d.]+)\)$/)?.[1] || 1);
    const brightened = [...document.querySelectorAll("*")].filter((el) => brightness(el) !== 1 && !settled.includes(el));
    // Settled answers are enabled again so that axe looks, in the colours they had while disabled.
    // axe takes no account of a filter, so a brightened button is given the colours it has on screen.
    const frozen = [...settled, ...brightened].flatMap((el) => paint(el, brightness(el)));
    frozen.forEach(({ el, painted }) => Object.assign(/** @type {HTMLElement} */ (el).style, painted));
    settled.forEach((el) => { el.disabled = false; });

    const { axe } = /** @type {any} */ (window);
    const { violations, passes } = await axe.run(document, {
      runOnly: ["color-contrast"],
      resultTypes: ["violations"],
      // Single characters count: a choice's number and a mark in a table are text.
      checks: { "color-contrast": { options: { ignoreLength: true } } },
    });

    settled.forEach((el) => { el.disabled = true; });
    frozen.forEach(({ el, style }) => el.setAttribute("style", style ?? ""));
    if (!passes.length) return ["axe judged no text on this page"];

    return violations.flatMap((v) => v.nodes).map((n) => {
      const { contrastRatio, fgColor, bgColor } = n.any[0].data;
      return `${contrastRatio}:1, ${fgColor} on ${bgColor}: ${n.html.slice(0, 120)}`;
    });
  }, INACTIVE_ACTIONS);
  expect(failures, where).toEqual([]);
}

const THEMES = ["light", "dark"];

/** expectReadable in each theme, for a state that takes a while to reach. */
async function expectReadableInBoth(page, where) {
  for (const theme of THEMES) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await expectReadable(page, `${where}, ${theme}`);
  }
}

// Every third skill is secure and the rest are weak and due, so each status shows.
const secure = { box: 5, correct: 6, streak: 6, lapses: 0, dueAt: 4e12, earned: 6 };
const someSecure = (i) => (i % 3 ? {} : secure);

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("every mark checked by name is still in the stylesheet", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const classes = [...OUTLINED, ...FILLED, ...DECORATION.split(", ")].flatMap((s) => s.match(/\.[a-z][\w-]*/g) || []);
  expect(classes.filter((c) => !css.includes(c))).toEqual([]);
});

for (const theme of THEMES) {
  test.describe(`text contrast in the ${theme} theme`, () => {
    test.use({ savedState: learner({ settings: { theme, sound: false } }) });

    test.describe("with progress", () => {
      test.use({ savedState: practisedLearner({ card: someSecure, settings: { theme, sound: false } }) });

      test("every kind of page", async ({ page }) => {
        test.slow();
        await open(page);
        for (const route of ROUTES) {
          await visit(page, route);
          await expectReadable(page, route);
        }
        await visit(page, "progress");
        const bars = page.locator(".skills-card > .grade-row > summary");
        for (const bar of await bars.all()) await bar.click();
        await expect(page.locator(".skill-list")).not.toHaveCount(0);
        await expectReadable(page, "progress, with its bars open");
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await expect(page.locator("#settings-menu")).toBeVisible();
        await expectReadable(page, "the settings menu");
        await page.keyboard.press("Escape");

        const { id } = content.grades.flatMap((g) => g.topics).find((t) => t.explainer);
        await visit(page, `learn/${id}`);
        await page.locator("#main .dig-deeper").first().click();
        await expect(page.locator(".explainer-modal-panel")).toBeVisible();
        await expectReadable(page, "an explainer in a dialog");
      });

      test("marks that mean different things differ in more than colour", async ({ page }) => {
        await open(page, "progress");
        await expectToldApart(page, [".skill-bar-track .skill-secure", ".skill-bar-track .skill-learning"]);
        await visit(page, "explore/three-minors");
        await expectToldApart(page, [".sg-alt", ".sg-aug2"]);
        await visit(page, "reference");
        await expectToldApart(page, [".ref-menu-item.active", ".ref-menu-item:not(.active)"]);
        await visit(page, "explore/keyboard");
        const key = (midi) => `#main .kb-key[data-midi="${midi}"]`;
        // C sharp up to F, so that each kind of key is a chosen, a between and a plain one.
        await page.locator(key(61)).click();
        await page.locator(key(65)).click();
        await expectToldApart(page, [65, 62, 72].map(key));
        await expectToldApart(page, [61, 63, 70].map(key));
        await expectReadable(page, "keyboard, an interval chosen");
        // The staff below has a note selected from the start.
        await expect(page.locator("#main .slot-ring")).toHaveCount(1);
        await page.evaluate(async () => {
          const { default: notation } = await import(/** @type {any} */ ("/src/notation.js"));
          document.getElementById("main").innerHTML = notation.keyboardHTML([61, 64])
            + '<span class="seq-note match">C4</span><span class="seq-note close">C4</span><span class="seq-note miss">C4</span>';
        });
        await expectReadable(page, "a printed keyboard, and a take's notes");
        await expectToldApart(page, [".seq-note.match", ".seq-note.close", ".seq-note.miss"]);
        await practise(page, "learn", "g1-notes");
        await page.locator("#main .idk-btn").click();
        await page.locator("#main .btn").last().click();
        await expectToldApart(page, [".done", ".now", "span:not([class*=o])"].map((dot) => `.progress-dots ${dot}`));
      });
    });

    test("on a phone", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page);
      await expectReadable(page, "home on a phone");
    });

    test("every way of answering, before and after", async ({ page }) => {
      test.slow();
      // Boots the app as src/main.js does, keeping hold of its router.
      await page.route("**/src/main.js", (route) => route.fulfill({
        contentType: "text/javascript",
        body: `import app from "./ui/app.js";
          import excerpts from "./content/aural/excerpts.js";
          import { sampleQuestions } from "../test/question-samples.js";
          await excerpts.load();
          window.samples = sampleQuestions();
          const { router } = app.boot();
          window.ask = (i) => {
            const { topic, q } = samples[i];
            router.navigate("quiz", { single: Object.assign({}, topic, { questions: () => q }) });
          };`,
      }));
      await open(page);
      const names = await page.evaluate(() => /** @type {any} */ (window).samples.map((s) => s.name));
      const giveUp = page.locator("#main .idk-btn:not(:disabled)");
      const ask = (i) => page.evaluate((n) => /** @type {any} */ (window).ask(n), i);

      for (const [i, name] of names.entries()) {
        await ask(i);
        await expectReadable(page, `${name}, unanswered`);
        if (await giveUp.count()) {
          await giveUp.click();
          await expectReadable(page, `${name}, "I don't know"`);
        }
        for (const right of [true, false]) {
          await ask(i);
          const answered = await page.evaluate(([n, wantRight]) => {
            const { q } = /** @type {any} */ (window).samples[n];
            const answer = q.extract ? q.extract.parts[0].answer : q.answer;
            const main = document.getElementById("main");
            const choice = [...main.querySelectorAll(".choice")].find((b) => (/** @type {any} */ (b)._choice === answer) === wantRight);
            const submit = main.querySelector(".describe-actions .btn, .build-actions .btn");
            if (choice) /** @type {HTMLElement} */ (choice).click();
            else if (!wantRight && submit) {
              main.querySelectorAll(".describe-value:first-child").forEach((b) => /** @type {HTMLElement} */ (b).click());
              /** @type {HTMLElement} */ (submit).click();
            } else return false;
            return true;
          }, [i, right]);
          if (!answered) continue;
          await expectReadable(page, `${name}, ${right ? "right" : "wrong"}`);
          if (await giveUp.count()) {
            await giveUp.click();
            await expectReadable(page, `${name}, wrong and then shown`);
          }
        }
      }
    });
  });
}

test.describe("on a first visit", () => {
  test.use({ savedState: null });

  test("the welcome page", async ({ page }) => {
    await open(page);
    await expectReadableInBoth(page, "welcome");
  });
});

test.describe("text contrast in both themes", () => {
  test.use({ savedState: learner({ settings: { sound: false } }) });

  test("a session's summary", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Practise theory" }).click();
    await finishSession(page);
    await expectReadableInBoth(page, "summary");
  });

  test("the summary of a good session, with its tune", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Practise theory" }).click();
    await page.locator("#main .choice, #main .idk-btn").first().click();
    await goHome(page);
    // The answers still to come may all be wrong, so only the last few are left to give.
    await page.evaluate((key) => {
      const saved = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...saved, idx: saved.total - 4, score: saved.total - 4, missedQuestions: [] }));
    }, quizResume.KEY);
    await page.getByRole("button", { name: "Resume" }).click();
    await finishSession(page);
    await expect(page.locator(".session-tune .staff-sounding").first()).toBeVisible();
    await expectReadableInBoth(page, "good summary");
  });

  test.describe("after a move up a grade", () => {
    test.use({ savedState: practisedLearner({ card: (_, id) => ({ items: itemMemory.note({}, practiceItems.listFor(id), [], Date.now() - srs.DAY) }), gradeHistory: { 2: Array(20).fill(1), 3: Array(20).fill(1) }, settings: { grade: 2, sound: false, sessionLength: 5 } }) });

    test("the summary", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Practise theory" }).click();
      await finishSession(page);
      await expect(page.getByRole("heading", { level: 1, name: "moved up to Grade 3" })).toBeInViewport();
      await expectReadableInBoth(page, "summary with a move up");
    });
  });

  test.describe("when the day's practice is done", () => {
    test.use({ savedState: learner({ totalAnswered: 400, streak: 47, bestStreak: 47, lastDay: srs.dayKey(Date.now()) }) });

    test("Home", async ({ page }) => {
      await open(page);
      await page.locator(".daily-motif button").click();
      await expect(page.locator(".daily-motif-name")).toHaveCSS("opacity", "1");
      await expect(page.locator(".streak-notes")).toBeVisible();
      await expectReadableInBoth(page, "done for today");
    });
  });

  test("a level check's answered question", async ({ page }) => {
    await open(page, "placement");
    const choice = page.locator("#main .choice").first();
    for (let i = 0; i < 20 && !(await choice.count()); i++) {
      await page.locator("#main .placement-skip").click();
      await page.getByRole("button", { name: "Next", exact: true }).click();
    }
    await choice.click();
    await expectReadableInBoth(page, "level check, answered");
  });

  test("a mock paper, its overview and its review", async ({ page }) => {
    await startMock(page);
    const choice = page.locator("#main .mock-choice");
    await mockUntil(page, choice);
    await choice.first().click();
    await page.locator("#main .mock-flag").click();
    await expectReadableInBoth(page, "mock paper, a chosen answer");
    await mockUntil(page, page.locator("#main .mock-overview"));
    await expectReadableInBoth(page, "mock paper, overview");
    await page.getByRole("button", { name: "Hand in the paper" }).click();
    await page.getByRole("button", { name: "Yes, hand it in" }).click();
    await expect(page.locator("#main .mock-review").first()).toBeVisible();
    await expectReadableInBoth(page, "mock paper, review");
  });

  test("connecting to GitHub", async ({ page }) => {
    await page.route("https://api.github.com/**", () => {}); // never answers
    await open(page, "data");
    await page.getByText("Set up GitHub sync").click();
    await page.getByLabel("GitHub token").fill("ghp_e2eFakeToken0123456789");
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.getByRole("button", { name: "Connecting…" })).toBeVisible();
    await expectReadableInBoth(page, "connecting");
  });

  test.describe("with sound on", () => {
    test.use({ savedState: learner() });

    test("the notes heard in sight-singing", async ({ page }) => {
      const { start, status, result } = await openSightSinging(page);
      await start();
      await expect(status).toContainText("Sing the whole phrase");
      await expectReadableInBoth(page, "sight-singing, listening");
      await sing(page, 261.63);
      await expect(status).toHaveText("Singing…");
      await hush(page);
      await expect(result).toBeVisible({ timeout: 8000 });
      await expectReadableInBoth(page, "sight-singing, scored");
    });

    test("a voice followed in the Playground", async ({ page }) => {
      await open(page, "play/sing-in-tune");
      await page.getByRole("button", { name: /then sing/ }).click();
      const status = page.locator("#main .sing-status");
      await expect(status).toContainText("Sing G", { timeout: 15000 });
      await sing(page, 174.61);
      await expect(status).toContainText("Go up");
      await expectReadableInBoth(page, "sing in tune, off the note");
      await sing(page, 196);
      await expect(status).toContainText("You held it", { timeout: 8000 });
      await expectReadableInBoth(page, "sing in tune, finished");
    });

    for (const [topic, start, cues] of /** @type {[string, RegExp, string[]][]} */ ([
      ["g0-aural-sing", /Hear & respond/, ["Playing…", "Sing now!"]],
      ["g0-aural-clap", /Hear & clap back/, ["Playing…", "Clap now!"]],
      ["g0-aural-pulse", /Play pulse & tap along/, ["Tapping…"]],
    ])) {
      test(`what the button says during ${topic}`, async ({ page }) => {
        await practise(page, "aural", topic);
        await page.getByRole("button", { name: start }).click();
        for (const cue of cues) {
          await expect(page.getByRole("button", { name: cue })).toBeVisible({ timeout: 15000 });
          await expectReadableInBoth(page, cue);
        }
      });
    }
  });
});
