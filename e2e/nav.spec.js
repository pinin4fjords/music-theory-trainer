// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { test, expect, open, learner, practisedLearner, ROUTES, visit } from "./fixtures.js";

const TABS = ["home", "learn", "aural", "exams", "progress", "reference", "explore", "play"];
const VIEWPORTS = [["laptop", 1280, 800], ["iPad portrait", 820, 1180], ["phone", 390, 844]];

for (const [name, width, height] of VIEWPORTS) {
  test(`every destination fits the ${name} header without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const tabs = page.locator("nav.tabs > button");
    await expect(tabs).toHaveCount(5);
    for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".grade-auto")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const [name, width, height] of VIEWPORTS) {
  test(`section tabs stay under the ${name} header as the page scrolls`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const hash of ["learn", "aural", "reference", "explore"]) {
      await open(page, hash);
      await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
      const strip = page.locator("nav.subtabs:visible");
      await expect(strip).toHaveCount(1);
      const [bar, header] = [await strip.boundingBox(), await page.locator("header.appbar").boundingBox()];
      expect(Math.abs(bar.y - header.height), hash).toBeLessThanOrEqual(1);
      expect(bar.width, hash).toBe(width);
      for (const tab of await strip.locator("button").all()) {
        expect(Math.round((await tab.boundingBox()).height), hash).toBeGreaterThanOrEqual(44);
      }
    }
  });
}

test("section tabs work from the keyboard, and the browser's Back returns to the side left", async ({ page }) => {
  await open(page, "aural");
  await page.locator("nav.subtabs:visible").getByRole("button", { name: "Theory" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.locator('[data-tab="aural"]')).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Theory lessons" })).toBeFocused();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Aural lessons" })).toBeVisible();
  await expect(page.locator('[data-tab="aural"]')).toHaveAttribute("aria-current", "page");
});

test("a control reached with Tab is never under the bottom bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "learn");
  await page.locator("#main button").first().focus();
  for (let i = 0; i < 45; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => page.evaluate(() => {
      const el = document.activeElement;
      return !el.closest("#main") || el.getBoundingClientRect().bottom <= document.querySelector("nav.tabs").getBoundingClientRect().top;
    })).toBe(true);
  }
});

test.describe("a long streak", () => {
  test.use({ savedState: learner({ streak: 365 }) });

  test("the header and page never scroll sideways from 320px to 1600px", async ({ page }) => {
    await open(page);
    // The first pixel past each header breakpoint is where its layout is tightest.
    const edges = [341, 380, 440, 521, 601, 861, 961, 1121, 1200];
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

  for (const width of [320, 360]) {
    test(`no tab scrolls sideways on a ${width}px phone`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 });
      for (const tab of TABS) {
        await open(page, tab);
        // System fonts differ in width, so this holds in a wide one too.
        for (const font of ["", "Verdana, 'DejaVu Sans'"]) {
          await page.evaluate((f) => document.documentElement.style.setProperty("--font-body", f), font);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${tab} ${font}`).toBeLessThanOrEqual(width);
        }
      }
    });
  }

  test("practice starts on a phone's first screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page);
    const start = page.getByRole("button", { name: "Practise theory" });
    const bar = page.locator("nav.tabs");
    expect((await start.boundingBox()).y + 48).toBeLessThan((await bar.boundingBox()).y);
  });

  for (const [name, width, height] of VIEWPORTS) {
    test(`Learn's controls are big enough to tap on a ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const tab of ["learn", "aural"]) {
        await open(page, tab);
        const small = await page.locator("#main button, #main input").evaluateAll((all) =>
          all.filter((el) => Math.round(el.getBoundingClientRect().height) < 44).map((el) => el.outerHTML.slice(0, 120)));
        expect(small, tab).toEqual([]);
      }
    });
  }
});

test("every page leaves space below its heading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  for (const hash of ROUTES) {
    await visit(page, hash);
    const gap = await page.locator("#main h1").evaluate((h1) =>
      (h1.nextElementSibling || h1.parentElement.nextElementSibling).getBoundingClientRect().top - h1.getBoundingClientRect().bottom);
    expect(Math.round(gap), hash).toBeGreaterThanOrEqual(12);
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

test("no badge on a card touches the card's title or leaves the card", async ({ page }) => {
  for (const width of [390, 820, 1180]) {
    await page.setViewportSize({ width, height: 800 });
    for (const tab of ["learn", "aural"]) {
      await open(page, tab);
      const badges = page.locator("#main .topic-badge");
      expect(await badges.count(), tab).toBeGreaterThan(0);
      const clashes = await badges.evaluateAll((all) => all.filter((badge) => {
        const card = badge.closest(".card");
        const [b, c, t] = [badge, card, card.querySelector(".topic-head")].map((el) => el.getBoundingClientRect());
        return b.top < t.bottom || b.right > c.right || b.bottom > c.bottom;
      }).map((badge) => badge.closest(".card").textContent.slice(0, 60)));
      expect(clashes, `${tab} at ${width}px`).toEqual([]);
    }
  }
});

test("the on-screen piano's black keys lie over the joins between white keys", async ({ page }) => {
  await open(page, "play/scales-chords");
  const box = (midi) => page.locator(`#pg-kb .kb-key[data-midi="${midi}"]`).boundingBox();
  const [c, cSharp, d, e, f] = await Promise.all([60, 61, 62, 64, 65].map(box));
  const join = (left, right) => (left.x + left.width + right.x) / 2;
  expect(Math.abs(cSharp.x + cSharp.width / 2 - join(c, d))).toBeLessThan(1);
  expect(d.x - (c.x + c.width)).toBeCloseTo(f.x - (e.x + e.width), 1);
  expect(cSharp.height).toBeLessThan(c.height);
});

test("the floating piano leaves the page and the tab bar uncovered, and moves by an octave", async ({ page }) => {
  for (const [width, height] of [[390, 800], [820, 1180], [1280, 800], [800, 390]]) {
    await page.setViewportSize({ width, height });
    await open(page, "learn");
    await page.locator(".piano-open").click();
    const dock = await page.locator(".piano-dock").boundingBox();
    const c5 = page.locator('.piano-dock .kb-key[data-midi="72"]');
    await expect(c5).toBeInViewport({ ratio: 0.98 });
    await expect(page.locator('.piano-dock .kb-key[data-midi="60"]')).toBeInViewport({ ratio: 0.98 });
    const before = await c5.boundingBox();
    await page.locator(".piano-dock .kb-lower").click();
    expect((await c5.boundingBox()).x - before.x).toBeCloseTo(7 * 46, 0);
    const end = () => page.evaluate(() => {
      document.documentElement.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      return document.querySelector("footer.note .footer-links").getBoundingClientRect().bottom;
    });
    await expect.poll(end, `${width}x${height}`).toBeLessThanOrEqual(dock.y);
    if (width <= 860) expect(dock.y + dock.height).toBeLessThanOrEqual((await page.locator("nav.tabs").boundingBox()).y + 1);
    await page.locator(".piano-close").click();
  }
});

test.describe("with touch", () => {
  test.use({ hasTouch: true });

  test("a piano too wide for the screen moves by its strip, and only by that, without playing", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (locator, by) => {
      const box = await locator.boundingBox();
      const y = box.y + box.height / 2;
      const at = (x) => [{ x, y }];
      const x = box.x + box.width / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(x) });
      for (let step = 1; step <= 5; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(x + by * step / 5) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    for (const route of ["play/scales-chords", "play/find-interval", "play/chords-in-key", "explore/keyboard", "explore/four-clefs", "the floating piano"]) {
      const floating = route === "the floating piano";
      await open(page, floating ? "learn" : route);
      if (floating) await page.locator(".piano-open").click();
      const piano = page.locator(floating ? ".piano-dock" : "#main");
      const row = piano.locator(".kb");
      const scrolled = () => row.evaluate((el) => el.scrollLeft);
      await expect(piano.locator(".kb-strip"), route).toBeVisible();
      await row.evaluate((el) => {
        el.scrollIntoView({ block: "center", behavior: "instant" });
        el.dataset.pressed = "0";
        el.addEventListener("pointerdown", () => { el.dataset.pressed = String(+el.dataset.pressed + 1); });
      });

      for (const way of [1, -1]) {
        const before = await scrolled();
        await swipe(piano.locator(".kb-strip-view"), way * 60);
        await expect.poll(async () => Math.sign(await scrolled() - before), `${route}, strip ${way}`).toBe(way);
      }
      expect(await row.getAttribute("data-pressed"), route).toBe("0");

      await row.evaluate((el) => { el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; });
      const before = await scrolled();
      const shown = await row.evaluate((el) => [...el.querySelectorAll(".kb-key:not(.black)")].findIndex((k) => k.getBoundingClientRect().left > innerWidth / 2));
      await swipe(piano.locator(".kb-key:not(.black)").nth(shown), -80);
      await expect.poll(() => row.getAttribute("data-pressed"), route).toBe("1");
      expect(await scrolled(), `${route}, a key`).toBe(before);
    }
  });
});

test("the strip goes when every key fits", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "play/chords-in-key");
  await expect(page.locator("#main .kb")).toBeVisible();
  await expect(page.locator("#main .kb-strip")).toBeHidden();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.locator("#main .kb-strip")).toBeVisible();
});

test("the note by the grade menu climbs a step a grade, its stem upright and turning at the middle line", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  for (let grade = 1; grade <= 8; grade++) {
    await page.locator("#grade-select").selectOption(String(grade));
    // Half a gap is one step; 0 is the bottom line.
    await expect.poll(() => page.evaluate(() => {
      const staff = document.getElementById("grade-staff");
      const lines = getComputedStyle(staff, "::before");
      const gap = parseFloat(lines.getPropertyValue("--stave-gap"));
      const bottomLine = staff.getBoundingClientRect().top + parseFloat(lines.top) + 4 * gap + 0.5;
      const head = staff.firstElementChild;
      const box = head.getBoundingClientRect();
      return {
        step: (bottomLine - (box.top + box.height / 2)) / (gap / 2),
        tilt: getComputedStyle(head).transform,
        stemUp: getComputedStyle(head, "::after").bottom === "3px",
      };
    }), `grade ${grade}`).toEqual({ step: grade - 1, tilt: "none", stemUp: grade < 5 });
  }
});

test.describe("on a first visit", () => {
  test.use({ savedState: null });
  test("the motif is drawn without moving the grade picker, and plays when pressed", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    await page.route("**/vexflow-bravura.js", async (route) => { await held; await route.continue(); });
    // The load event waits for the notation library.
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".grade-pick")).toHaveCount(8);
    const picker = page.locator(".grade-pick").first();
    // offsetTop leaves out the page's entrance animation.
    const layoutTop = () => picker.evaluate((el) => {
      let top = 0;
      for (let at = el; at; at = at.offsetParent) top += at.offsetTop;
      return top;
    });
    const motif = page.locator(".playable-staff");
    await expect(motif.getByRole("button", { name: /^Hear it: The motif/ })).toBeVisible();
    await expect(picker).toBeInViewport({ ratio: 1 });
    await expect(motif.locator("svg")).toHaveCount(0);
    const before = await layoutTop();
    release();
    await expect(motif.locator("svg")).toBeVisible();
    const after = await layoutTop();
    expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
    // On the notes themselves, which the button's press area covers.
    const { x, y, width, height } = await motif.locator("svg").boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2);
    await expect(motif).toHaveClass(/playing/);
  });
});
