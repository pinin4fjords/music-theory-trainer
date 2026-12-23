import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test, expect, open, learner, practisedLearner, openSightSinging, practise, finishSession, startMock, mockUntil, sing, hush } from "./fixtures.js";
import content from "../src/content/index.js";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

// axe passes over every disabled control, but a settled answer is disabled and
// is there to be read, as is a button saying what is happening. Only buttons
// that cannot be used at the moment are left out, as WCAG 1.4.3 allows.
const INACTIVE_ACTIONS = `.btn:not(.describe-value, [aria-busy="true"]), .idk-btn, .audio-btn, .staff-editor-btn`;

/**
 * Checks the contrast of all the text now on the page, and of notes faded
 * because they are given, `where` naming it in a failure. axe cannot judge
 * text over a gradient, a picture or another drawn shape, or a music-font
 * glyph; those are not reported.
 */
async function expectReadable(page, where) {
  if (!(await page.evaluate(() => "axe" in window))) await page.evaluate(axeSource);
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

// One reference section for each layout, with and without signs.
const layouts = new Map(content.reference.map((s) => {
  const signs = !!s.glyphs || (s.items || []).some((item) => item.glyph);
  return [`${s.type} ${signs}`, s.id];
}));

const TABS = ["home", "learn", "aural", "exams", "explore", "play", "progress", "data", "reference", "placement", "mock", "aural-test"];
const ROUTES = [
  ...TABS,
  ...content.grades.map((g) => `learn/${g.topics[0].id}`),
  ...content.auralGrades.map((g) => `aural/${g.topics[0].id}`),
  `teach/${content.grades[0].topics[0].id}`,
  ...content.explainers.map((e) => `explore/${e.id}`),
  ...[...layouts.values()].map((id) => `reference/${id}`),
];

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
          await page.evaluate((hash) => new Promise((resolve) => {
            if (location.hash === "#" + hash) resolve();
            addEventListener("hashchange", () => requestAnimationFrame(() => resolve()), { once: true });
            location.hash = hash;
          }), route);
          await expect(page.locator("#main h1").first()).toBeVisible();
          await expectReadable(page, route);
        }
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
