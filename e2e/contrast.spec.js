import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test, expect, expectOnScale, open, learner, practisedLearner, openSightSinging, practise, finishSession, startMock, mockUntil, sing, hush, ROUTES, visit } from "./fixtures.js";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

// axe passes over every disabled control, but a settled answer is disabled and
// is there to be read, as is a button saying what is happening. Only buttons
// that cannot be used at the moment are left out, as WCAG 1.4.3 allows.
const INACTIVE_ACTIONS = `.btn:not(.describe-value, [aria-busy="true"]), .idk-btn, .audio-btn, .staff-editor-btn`;

// Marks drawn with CSS that say something by being seen, and the property that draws each.
const MARKS = {
  ".pitch-zone": "borderLeftColor",
  ".pitch-bar": "borderTopColor",
  ".pitch-needle": "backgroundColor",
  ".kb-key": "borderBottomColor",
  ".skill-secure": "backgroundColor",
  ".skill-learning, .skill-unseen": "borderTopColor",
  ".progress-dots span": "borderTopColor",
  ".day i": "borderTopColor",
  ".nt-bar, .nt-dotted-bar": "borderTopColor",
  ".data-status-pulse, .home-data-dot": "backgroundColor",
  "input:not([type=checkbox], [type=range], [type=file]), textarea": "borderTopColor",
};
// Parts of a drawing that would say as much if they were missing.
const DECORATION = ".lab-string-box, .lab-string-wave-echo, .csp-center";

/** Checks that the marks and drawn shapes now on the page stand out at 3:1 from what is behind them. */
async function expectMarksSeen(page, where) {
  const faint = await page.evaluate(([marks, decoration]) => {
    const { Color, flattenColors, getContrast } = /** @type {any} */ (window).axe.commons.color;
    const parse = (css) => { const c = new Color(); c.parseString(css); return c; };
    const paperUnder = (el) => {
      const c = parse(getComputedStyle(el).backgroundColor);
      return c.alpha === 1 || !el.parentElement ? c : flattenColors(c, paperUnder(el.parentElement));
    };
    const ratio = (el, css, opacity = 1) => {
      const paper = paperUnder(el.parentElement);
      const ink = parse(css);
      ink.alpha *= opacity;
      return getContrast(paper, flattenColors(ink, paper));
    };
    const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
    const seen = [];
    for (const [selector, property] of Object.entries(marks)) {
      for (const el of document.querySelectorAll(selector)) if (shown(el)) seen.push([el, ratio(el, getComputedStyle(el)[property])]);
    }
    for (const el of document.querySelectorAll("#main svg :is(path, line, rect, circle, ellipse, polygon, polyline)")) {
      if (!shown(el) || el.matches(decoration)) continue;
      let opacity = 1;
      for (let up = el; up.tagName !== "svg"; up = up.parentElement) opacity *= Number(getComputedStyle(up).opacity);
      const { fill, fillOpacity, stroke, strokeOpacity } = getComputedStyle(el);
      const paints = [[fill, fillOpacity], [stroke, strokeOpacity]]
        .filter(([paint, alpha]) => paint !== "none" && Number(alpha) && parse(paint).alpha > 0);
      if (paints.length && opacity) seen.push([el, Math.max(...paints.map(([paint, alpha]) => ratio(el, paint, alpha * opacity)))]);
    }
    return [...new Set(seen.filter(([, r]) => r < 3)
      .map(([el, r]) => `${r.toFixed(2)}:1, ${el.tagName.toLowerCase()} ${el.getAttribute("class") || el.outerHTML.slice(0, 90)}`))];
  }, /** @type {[Record<string, string>, string]} */ ([MARKS, DECORATION]));
  expect(faint, `marks too faint to see: ${where}`).toEqual([]);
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
 * of notes faded because they are given, `where` naming it in a failure. axe cannot judge
 * text over a gradient, a picture or another drawn shape, or a music-font
 * glyph; those are not reported.
 */
async function expectReadable(page, where) {
  await expectOnScale(page, where);
  if (!(await page.evaluate(() => "axe" in window))) await page.evaluate(axeSource);
  await expectMarksSeen(page, where);
  const failures = await page.evaluate(async (inactive) => {
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
    const settled = [...document.querySelectorAll(":disabled")].filter((el) => !el.matches(inactive));
    // Enabled again so that axe looks, in the colours they had while disabled.
    const frozen = settled.flatMap((el) => [el, ...el.querySelectorAll("*")]).map((el) => {
      const { color, backgroundColor, opacity } = getComputedStyle(el);
      return { el, style: el.getAttribute("style"), painted: { color, backgroundColor, opacity, transition: "none" } };
    });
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

    const { Color, flattenColors, getContrast } = axe.commons.color;
    const parse = (css) => { const c = new Color(); c.parseString(css); return c; };
    const paperUnder = (el) => {
      const c = parse(getComputedStyle(el).backgroundColor);
      return c.alpha === 1 || !el.parentElement ? c : paperUnder(el.parentElement);
    };
    const faintNotes = [...document.querySelectorAll(".staff .fixed-note")].flatMap((note) => {
      const ink = parse(getComputedStyle(note.querySelector(".note-slot") || note).color);
      ink.alpha *= Number(getComputedStyle(note).opacity);
      const paper = paperUnder(note);
      const ratio = getContrast(paper, flattenColors(ink, paper));
      return ratio < 3 ? [`${ratio.toFixed(2)}:1, a given note on the staff`] : [];
    });
    return faintNotes.concat(violations.flatMap((v) => v.nodes).map((n) => {
      const { contrastRatio, fgColor, bgColor } = n.any[0].data;
      return `${contrastRatio}:1, ${fgColor} on ${bgColor}: ${n.html.slice(0, 120)}`;
    }));
  }, INACTIVE_ACTIONS);
  expect(failures, where).toEqual([]);
}

const THEMES = ["light", "dark"];

/** expectReadable in each theme, for a state that takes a while to reach. */
async function expectReadableInBoth(page, where) {
  for (const theme of THEMES) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    // WebKit goes on reporting the old theme's text colours for a moment.
    await page.waitForTimeout(250);
    await expectReadable(page, `${where}, ${theme}`);
  }
}

// Every third skill is secure and the rest are weak and due, so each status shows.
const secure = { box: 5, correct: 6, streak: 6, lapses: 0, dueAt: 4e12, earned: 6 };
const someSecure = (i) => (i % 3 ? {} : secure);

test.use({ contextOptions: { reducedMotion: "reduce" } });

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
      });

      test("marks that mean different things differ in more than colour", async ({ page }) => {
        await open(page, "progress");
        await expectToldApart(page, [".skill-key .skill-secure", ".skill-key .skill-learning"]);
        await visit(page, "explore/three-minors");
        await expectToldApart(page, [".sg-alt", ".sg-aug2"]);
        await visit(page, "explore/keyboard");
        const key = (midi) => `#main .kb-key[data-midi="${midi}"]`;
        // C sharp up to F, so that each kind of key is a chosen, a between and a plain one.
        await page.locator(key(61)).click();
        await page.locator(key(65)).click();
        await expectToldApart(page, [65, 62, 72].map(key));
        await expectToldApart(page, [61, 63, 70].map(key));
        await expectReadable(page, "keyboard, an interval chosen");
        await practise(page, "learn", "g1-notes");
        await page.locator("#main .idk-btn").click();
        await page.locator("#main .btn").last().click();
        await expectToldApart(page, [".done", ".now", "span:not([class*=o])"].map((dot) => `.progress-dots ${dot}`));
      });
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

test.describe("text contrast in both themes", () => {
  test.use({ savedState: learner({ settings: { sound: false } }) });

  test("a session's summary", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Practise theory" }).click();
    await finishSession(page);
    await expectReadableInBoth(page, "summary");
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
