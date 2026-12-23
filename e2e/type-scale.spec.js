import { test, expect, open, learner, practisedLearner, finishSession, startMock, ROUTES } from "./fixtures.js";

/**
 * Checks that all the text now on the page is drawn at a size and weight on the
 * type scale. test/type-scale.test.js reads the stylesheet; this also sees what
 * the browser's own styles do, such as making bold inside semibold heavier.
 */
async function expectOnScale(page, where) {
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
    while (texts.nextNode()) {
      const el = texts.currentNode.parentElement;
      // Drawings have their own units, and a music sign is scaled to its words.
      if (!texts.currentNode.textContent.trim() || !el.getClientRects().length || el.closest("svg, .music-glyph")) continue;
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

test.describe("text sizes and weights", () => {
  test.describe("with progress", () => {
    test.use({ savedState: practisedLearner() });

    for (const width of [390, 820, 1280]) {
      test(`every kind of page, ${width}px wide`, async ({ page }) => {
        test.slow();
        await page.setViewportSize({ width, height: 900 });
        await open(page);
        await page.locator("#settings-toggle").click();
        await expectOnScale(page, "the settings menu");
        for (const route of ROUTES) {
          await open(page, route);
          await expectOnScale(page, route);
          const spill = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          expect(spill, `${route} scrolls sideways`).toBeLessThanOrEqual(0);
        }
      });
    }
  });

  test.describe("on a first visit", () => {
    test.use({ savedState: null });
    test("the welcome page", async ({ page }) => {
      await open(page);
      await expectOnScale(page, "welcome");
    });
  });

  test.describe("while answering", () => {
    test.use({ savedState: learner({ settings: { sound: false } }) });

    test("a question, its answer and the summary", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Practise theory" }).click();
      await expect(page.locator("#main .progress-count")).toBeVisible();
      await expectOnScale(page, "question");
      await page.locator("#main .choice:not(:disabled), #main .idk-btn").first().click();
      await expectOnScale(page, "answered");
      const giveUp = page.locator("#main .idk-btn:not(:disabled)", { hasText: "Show me the answer" });
      if (await giveUp.count()) await giveUp.click();
      await page.locator("#main .btn").last().click();
      await finishSession(page);
      await expectOnScale(page, "summary");
    });

    test("a mock paper and its review", async ({ page }) => {
      await startMock(page);
      await expectOnScale(page, "mock paper");
      while (!(await page.locator("#main .mock-overview").count())) await page.locator("#main .mock-next").click();
      await expectOnScale(page, "overview");
      await page.getByRole("button", { name: "Hand in the paper" }).click();
      await page.getByRole("button", { name: "Yes, hand it in" }).click();
      await expect(page.locator("#main .mock-review").first()).toBeVisible();
      await expectOnScale(page, "review");
    });
  });
});
