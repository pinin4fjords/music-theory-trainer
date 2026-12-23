import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test, expect, open, learner, openSightSinging, practise, finishSession } from "./fixtures.js";
import content from "../src/content/index.js";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

// axe passes over every disabled control, but a settled answer is disabled and
// is there to be read, as is the cue to sing. Only buttons that do something
// and cannot be used at the moment are left out, as WCAG 1.4.3 allows.
const INACTIVE_ACTIONS = ".btn:not(.describe-value, .mic-singing), .idk-btn, .audio-btn, .staff-editor-btn";

/**
 * Checks the contrast of all the text now on the page, `where` naming it in a
 * failure. axe cannot judge text over a gradient, a picture or another drawn
 * shape, or a music-font glyph; those are not reported.
 */
async function expectReadable(page, where) {
  if (!(await page.evaluate(() => "axe" in window))) await page.evaluate(axeSource);
  const failures = await page.evaluate(async (inactive) => {
    await Promise.all(document.getAnimations()
      .filter((a) => a.effect.getComputedTiming().iterations !== Infinity)
      .map((a) => a.finished.catch(() => {})));
    const settled = [...document.querySelectorAll(":disabled")].filter((el) => !el.matches(inactive));
    // Enabled again so that axe looks, in the colours they had while disabled.
    const frozen = settled.flatMap((el) => [el, ...el.querySelectorAll("*")]).map((el) => {
      const { color, backgroundColor, opacity } = getComputedStyle(el);
      return { el, style: el.getAttribute("style"), painted: { color, "background-color": backgroundColor, opacity, transition: "none" } };
    });
    frozen.forEach(({ el, painted }) => Object.entries(painted).forEach(([k, v]) => el.style.setProperty(k, v, "important")));
    settled.forEach((el) => { el.disabled = false; });

    const { axe } = /** @type {any} */ (window);
    const { violations, passes } = await axe.run(document, {
      runOnly: ["color-contrast"],
      // Single characters count: a choice's number and a mark in a table are text.
      checks: { "color-contrast": { options: { ignoreLength: true } } },
    });

    settled.forEach((el) => { el.disabled = true; });
    frozen.forEach(({ el, style }) => (style === null ? el.removeAttribute("style") : el.setAttribute("style", style)));
    if (!passes.length) return ["axe judged no text on this page"];
    return violations.flatMap((v) => v.nodes).map((n) => {
      const { contrastRatio, fgColor, bgColor } = n.any[0].data;
      return `${contrastRatio}:1, ${fgColor} on ${bgColor}: ${n.html.slice(0, 120)}`;
    });
  }, INACTIVE_ACTIONS);
  expect(failures, where).toEqual([]);
}

const TABS = ["home", "learn", "aural", "exams", "explore", "play", "progress", "data", "reference", "placement", "mock", "aural-test"];
const ROUTES = [
  ...TABS,
  ...content.grades.map((g) => `learn/${g.topics[0].id}`),
  ...content.auralGrades.map((g) => `aural/${g.topics[0].id}`),
  `teach/${content.grades[0].topics[0].id}`,
  ...content.explainers.map((e) => `explore/${e.id}`),
  ...content.reference.map((s) => `reference/${s.id}`),
];

// Every third skill secure and the rest weak and due, so each status shows.
const objectives = [...content.grades, ...content.auralGrades].flatMap((g) => g.topics).flatMap((t) => t.objectives || []);
const weak = { box: 1, seen: 6, correct: 2, streak: 0, lapses: 4, avgMs: 1500, lastSeen: 0, dueAt: 0, evidence: 6, earned: 2 };
const secure = { ...weak, box: 5, correct: 6, streak: 6, lapses: 0, dueAt: 4e12, earned: 6 };
const history = { srs: Object.fromEntries(objectives.map((o, i) => [o.id, i % 3 ? weak : secure])), totalAnswered: 600 };

for (const theme of ["light", "dark"]) {
  test.describe(`text contrast in the ${theme} theme`, () => {
    test.use({ savedState: learner({ settings: { theme, sound: false } }), contextOptions: { reducedMotion: "reduce" } });

    test.describe("with progress", () => {
      test.use({ savedState: learner({ ...history, settings: { theme, sound: false } }) });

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
          window.ask = (i) => {
            const { topic, q } = samples[i];
            inst.router.navigate("quiz", { single: Object.assign({}, topic, { questions: () => q }) });
          };
          window.inst = app.boot();`,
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
            if (!choice && (wantRight || !submit)) return false;
            if (choice) /** @type {HTMLElement} */ (choice).click();
            else {
              main.querySelectorAll(".describe-value:first-child").forEach((b) => /** @type {HTMLElement} */ (b).click());
              /** @type {HTMLElement} */ (submit).click();
            }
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

    test("a session's summary", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Practise theory" }).click();
      await finishSession(page);
      await expectReadable(page, "summary");
    });

    test("a level check's answered question", async ({ page }) => {
      await open(page, "placement");
      const choice = page.locator("#main .choice").first();
      for (let i = 0; i < 20 && !(await choice.count()); i++) {
        await page.locator("#main .placement-skip").click();
        await page.getByRole("button", { name: "Next", exact: true }).click();
      }
      await choice.click();
      await expectReadable(page, "level check, answered");
    });

    test("a mock paper, its overview and its review", async ({ page }) => {
      await open(page, "mock");
      await page.getByRole("button", { name: /^Start/ }).first().click();
      const choice = page.locator("#main .mock-choice").first();
      for (let i = 0; i < 60 && !(await choice.count()); i++) await page.locator("#main .mock-next").click();
      await choice.click();
      await page.locator("#main .mock-flag").click();
      await expectReadable(page, "mock paper, a chosen answer");
      for (let i = 0; i < 60 && !(await page.locator("#main .mock-overview").count()); i++) {
        await page.locator("#main .mock-next").click();
      }
      await expectReadable(page, "mock paper, overview");
      await page.getByRole("button", { name: "Hand in the paper" }).click();
      await page.getByRole("button", { name: "Yes, hand it in" }).click();
      await expect(page.locator("#main .mock-review").first()).toBeVisible();
      await expectReadable(page, "mock paper, review");
    });

    test.describe("with sound on", () => {
      test.use({ savedState: learner({ settings: { theme } }) });
      const sing = (page, hz) => page.evaluate((f) => /** @type {any} */ (window).__e2e.mic.sing(f), hz);

      test("the notes heard in sight-singing", async ({ page }) => {
        const { start, status, result } = await openSightSinging(page);
        await start();
        await expect(status).toContainText("Sing the whole phrase");
        await expectReadable(page, "sight-singing, listening");
        await sing(page, 261.63);
        await expect(status).toHaveText("Singing…");
        await page.evaluate(() => /** @type {any} */ (window).__e2e.mic.silence());
        await expect(result).toBeVisible({ timeout: 5000 });
        await expectReadable(page, "sight-singing, scored");
      });

      test("the cue to sing a phrase back", async ({ page }) => {
        await practise(page, "aural", "g4-aural-memory");
        await page.getByRole("button", { name: /Hear & respond/ }).click();
        await expect(page.locator("#main .mic-singing")).toBeVisible({ timeout: 25000 });
        await expectReadable(page, "singing back");
      });
    });
  });
}
