import { test, expect, open, learner, practisedLearner } from "./fixtures.js";

const TABS = ["home", "learn", "aural", "exams", "progress"];

for (const [name, width, height] of [["laptop", 1280, 800], ["iPad portrait", 820, 1180], ["phone", 390, 844]]) {
  test(`every destination fits the ${name} header without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    for (const tab of TABS) {
      const box = await page.locator(`nav.tabs [data-tab="${tab}"]`).boundingBox();
      expect(box, tab).not.toBeNull();
      expect(box.x, tab).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, tab).toBeLessThanOrEqual(width);
    }
    await expect(page.locator("#library-toggle")).toBeInViewport();
    await expect(page.locator("#grade-auto")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test.describe("a long streak", () => {
  test.use({ savedState: learner({ streak: 365 }) });

  test("the header and page never scroll sideways from 320px to 1600px", async ({ page }) => {
    await open(page);
    // The first pixel past each header breakpoint is where its layout is tightest.
    const edges = [461, 601, 861, 961, 1200];
    const sweep = Array.from({ length: 65 }, (_, i) => 320 + i * 20);
    for (const width of [...sweep, ...edges]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() => [document.querySelector("header.appbar"), document.documentElement]
        .map((el) => el.scrollWidth - el.clientWidth));
      expect(overflow, `header and page overflow at ${width}px`).toEqual([0, 0]);
    }
  });
});

test.describe("a learner with weak and due skills everywhere", () => {
  test.use({ savedState: practisedLearner() });

  test("no tab scrolls sideways on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const tab of TABS) {
      await open(page, tab);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), tab).toBeLessThanOrEqual(360);
    }
  });
});

test("every page leaves space below its heading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const hash of [...TABS, "explore", "explore/harmonic-series", "play", "data", "reference", "placement", "mock", "aural-test", "learn/g4-key-signatures", "teach/4"]) {
    await open(page, hash);
    const gap = await page.locator("#main h1").evaluate((h1) =>
      h1.nextElementSibling.getBoundingClientRect().top - h1.getBoundingClientRect().bottom);
    expect(gap, hash).toBeGreaterThanOrEqual(12);
  }
});

test("the Exams tab stays current through a mock paper's landing", async ({ page }) => {
  await open(page, "exams");
  await page.getByRole("button", { name: "Set up a paper" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mock papers" })).toBeVisible();
  await expect(page.locator('nav.tabs [data-tab="exams"]')).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Back to Exams" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Exams" })).toBeVisible();
});
