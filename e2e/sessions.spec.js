import { test, expect, learner, open, goHome, goTab, practise, finishSession, startMock, mockUntil, savedProgress, audioState, expectSilence } from "./fixtures.js";
import srs from "../src/core/srs.js";

const answered = async (page) => (await savedProgress(page)).totalAnswered || 0;

test("a theory session runs from Home to its summary and is saved", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Practise theory" }).click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
  const count = await finishSession(page);
  expect(count).toBeGreaterThan(0);
  expect(await answered(page)).toBe(count);
});

test("a scheduled aural session starts from Home for a learner with no aural history", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Practise aural" }).click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
  const count = await finishSession(page);
  expect(count).toBeGreaterThan(0);
  const skills = Object.keys((await savedProgress(page)).srs);
  expect(skills.every((id) => id.startsWith("aural-"))).toBe(true);
});

test("an aural session runs to its summary and leaves nothing sounding", async ({ page }) => {
  await practise(page, "aural", "g4-aural-features");
  const count = await finishSession(page);
  expect(count).toBeGreaterThan(0);
  expect(await answered(page)).toBe(count);
  expect((await audioState(page)).starts).toBeGreaterThan(0);
  await goHome(page);
  await expectSilence(page);
});

test("staff notation is laid out with the music font", async ({ page }) => {
  await open(page, "play/scales-chords");
  const staff = page.locator("#main .staff svg").first();
  await expect(staff).toBeVisible();
  const box = await staff.boundingBox();
  expect(box.width).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.fonts.check("30px Bravura"))).toBe(true);
  const noteheads = await page.locator("#main .staff svg .vf-notehead").count();
  expect(noteheads).toBe(8);
});

test("a ledger-line build task takes a click past the third ledger line above or below the stave", async ({ page }) => {
  await open(page, "play/scales-chords");
  for (const side of ["above", "below"]) {
    const point = await page.evaluate(async (side) => {
      const M = (await import("/src/music.js")).default;
      const N = (await import("/src/notation.js")).default;
      const SE = (await import("/src/staff-editor.js")).default;
      const content = (await import("/src/content/index.js")).default;
      const rng = (await import("/src/core/rng.js")).default;
      await N.load();

      const id = "notation.ledger-lines.construct.g3";
      const topic = content.grades.flatMap((g) => g.topics).find((t) => (t.objectives || []).some((o) => o.id === id));
      const furthest = (task) => {
        const steps = M.diatonic(task.target[0]) - N.topLine(task.clef);
        return side === "above" ? steps === 7 : steps === -15;
      };
      let task;
      for (let seed = 0; !task || !furthest(task); seed++) task = topic.questions.forObjective(id, rng.create("ledger-e2e-" + seed)).buildTask;

      document.querySelector("#main .staff-editor")?.remove();
      const editor = SE.create(task);
      document.getElementById("main").prepend(editor.el);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const svg = editor.el.querySelector("svg");
      const [top, next] = [...svg.querySelectorAll(".vf-stave path")].slice(0, 2).map((p) => p.getBBox().y);
      const target = task.target[0];
      const y = top - (M.diatonic(target) - N.topLine(task.clef)) * (next - top) / 2;
      const x = Number(svg.querySelector(".note-slot text").getAttribute("x"));
      const screen = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      return { x: screen.x, y: screen.y, expected: M.spelledName(target, { unicode: false }) + target.octave };
    }, side);

    await page.mouse.click(point.x, point.y);
    await expect(page.locator("#main .staff-editor .note-slot")).toHaveAttribute("aria-label", point.expected);
  }
});

test("a mock paper left part-way can be carried on where it stopped", async ({ page }) => {
  await startMock(page);
  await expect(page.getByRole("heading", { name: /^Question 1 of \d+$/ })).toBeVisible();
  await expect(page.getByRole("timer")).toContainText("left");
  await page.locator("#main .mock-next").click();
  await expect(page.getByRole("heading", { name: /^Question 2 of/ })).toBeVisible();

  await goHome(page);
  await open(page, "mock");
  await page.locator("#main .mock-resume").getByRole("button", { name: "Carry on" }).click();
  await expect(page.getByRole("heading", { name: /^Question 2 of/ })).toBeVisible();
});

test("the aural test simulation plays a test, falls silent when left, and can be carried on", async ({ page }) => {
  await open(page, "aural-test");
  await page.getByRole("button", { name: "Start the tests" }).click();
  await page.getByRole("button", { name: /Hear & respond/ }).click();
  await expect.poll(async () => (await audioState(page)).pending, { timeout: 15000 }).toBeGreaterThan(0);

  await goHome(page);
  await expectSilence(page);
  await goTab(page, "exams");
  await expect(page.locator("#main .mock-resume")).toContainText("Carry on your aural tests");
});

test("a mock paper keeps a staff answer from its first edit", async ({ page }) => {
  await startMock(page);
  const panel = page.locator("#main .build-panel");
  await mockUntil(page, panel);
  const where = await page.locator("#main .mock-where").textContent();
  const labels = () => panel.locator(".note-slot").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const before = await labels();
  const tools = panel.locator(".staff-editor-controls button:not([aria-label='Previous note'], [aria-label='Next note'])");
  const unchanged = async () => JSON.stringify(await labels()) === JSON.stringify(before);
  // A beam tool does nothing on a note that cannot join the next, so the
  // selection moves along until some tool changes the answer.
  for (let n = 0; n < 16 && (await unchanged()); n++) {
    for (let i = 0; i < (await tools.count()) && (await unchanged()); i++) await tools.nth(i).click();
    if (await unchanged()) await panel.getByRole("button", { name: "Next note", exact: true }).click();
  }
  const edited = await labels();
  expect(edited).not.toEqual(before);
  await page.locator("#main .mock-next").click();
  await page.getByRole("button", { name: "← Previous" }).click();
  await expect(page.locator("#main .mock-where")).toHaveText(where);
  expect(await labels()).toEqual(edited);
});

for (const [name, width, height] of [["phone", 390, 664], ["small phone", 320, 568], ["phone on its side", 844, 390]]) {
  test(`the staff editor's buttons stay on screen beside a long answer on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "play/scales-chords");
    await page.evaluate(async () => {
      const load = async (path) => (await import(path)).default;
      const N = await load("/src/notation.js");
      const C = await load("/src/ui/components.js");
      const build = await load("/src/ui/quiz/build.js");
      await N.load();
      const columns = Array.from({ length: 24 }, () => [{ letter: "B", accidental: 0, octave: 4 }]);
      const buildTask = {
        clef: "treble", timeSignature: "4/4", columns, target: columns.map(([n]) => n), editableCols: [23],
        rhythm: columns.map(() => ({ duration: "q" })), allowAccidentals: false,
        tools: ["duration", "dot", "rest", "insert"], durations: ["w", "h", "q", "8", "16"],
      };
      const card = C.el(`<div class="card"></div>`);
      document.getElementById("main").replaceChildren(card);
      build.render(card, { buildTask }, C, {}, () => {}, null, {});
    });
    const box = (selector) => page.locator(selector).boundingBox();
    const buttons = page.locator(".staff-editor-btn");
    const staff = page.locator(".staff-system");
    await expect(buttons).toHaveCount(13);
    const [header, tabs] = [await box("header.appbar"), await box("nav.tabs")];
    for (const [target, edge, y] of [
      [staff.first(), "top", header.height + 10],
      [staff.nth(2), "top", header.height + 10],
      [page.locator(".build-actions"), "bottom", tabs.y],
    ]) {
      await target.evaluate((el, [side, to]) => window.scrollBy(0, el.getBoundingClientRect()[side] - to), [edge, y]);
      const stage = await box(".staff-editor-stage");
      const rects = await buttons.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
      for (const r of rects) {
        expect(r.left).toBeGreaterThanOrEqual(stage.x + stage.width);
        expect(r.right).toBeLessThanOrEqual(width);
        expect(r.top).toBeGreaterThanOrEqual(header.y + header.height);
        expect(r.bottom).toBeLessThanOrEqual(tabs.y);
        expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
      }
    }
    const [check, rail] = [await box(".build-actions"), await box(".staff-editor-controls")];
    expect(check.x + check.width).toBeLessThanOrEqual(rail.x);
    await expect(staff.last()).toBeInViewport({ ratio: 1 });
  });
}

test("a long melody in the staff editor wraps onto systems with room to tap", async ({ page }) => {
  await open(page, "play/scales-chords");
  const gaps = await page.evaluate(async () => {
    const N = (await import("/src/notation.js")).default;
    const SE = (await import("/src/staff-editor.js")).default;
    await N.load();
    const letters = ["C", "D", "E", "F", "G", "A", "B"];
    const columns = Array.from({ length: 65 }, (_, i) => [{ letter: letters[i % 7], accidental: 0, octave: 4 + (Math.floor(i / 7) % 2) }]);
    const ed = SE.create({
      clef: "treble", timeSignature: "7/4", columns, editableCols: [], tools: ["barline"],
      rhythm: columns.map((_, i) => ({ duration: i % 3 ? "8" : "q" })),
    });
    const main = document.getElementById("main");
    main.prepend(ed.el);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const width = ed.el.getBoundingClientRect().width;
    return [...ed.el.querySelectorAll(".staff-system")].map((sys) => {
      const xs = [...sys.querySelectorAll(".note-slot")].map((s) => s.getBoundingClientRect().left);
      const box = sys.querySelector("svg").getBoundingClientRect();
      return { fits: box.width <= width + 1, height: box.height, gap: Math.min(...xs.slice(1).map((x, i) => x - xs[i])) };
    });
  });
  expect(gaps.length).toBeGreaterThan(1);
  gaps.forEach((g) => {
    expect(g.fits).toBe(true);
    expect(g.height).toBeGreaterThan(90);
    expect(g.gap).toBeGreaterThan(28);
  });
});

test("one skill drilled across grades records only that skill, and its misses can be drilled again", async ({ page }) => {
  await open(page, "learn/g3-compound");
  const row = page.locator("#main .skill-row").filter({ hasText: "Add bar lines in compound time" });
  await row.getByRole("button", { name: /drill across grades$/ }).click();
  await finishSession(page);
  const drilled = Object.keys((await savedProgress(page)).srs).sort();
  expect(drilled).toEqual(["rhythm.barlines.g1", "rhythm.barlines.g2", "rhythm.barlines.g3"]);

  await page.locator("#main .miss-review").getByRole("button", { name: /^Drill again/ }).first().click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
});

test.describe("questions on an extract", () => {
  // Reduced motion, as Playwright's click loses the page's place if it lands during a smooth scroll.
  test.use({ savedState: learner({ settings: { grade: 5 } }), contextOptions: { reducedMotion: "reduce" } });

  const inView = (page, selector) => page.locator(selector).evaluateAll((nodes) => {
    const top = document.querySelector("header.appbar").getBoundingClientRect().bottom;
    const tabs = document.querySelector("nav.tabs").getBoundingClientRect();
    const bottom = tabs.top > innerHeight / 2 ? tabs.top : innerHeight;
    return nodes.length > 0 && nodes.every((n) => {
      const r = n.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.top >= top - 1 && r.bottom <= bottom + 1 && (n.contains(at) || at.contains(n));
    });
  });

  for (const [name, width, height] of [["an upright iPad", 820, 1180], ["an iPad on its side", 1180, 820]]) {
    test(`keep the music and the question in view together on ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await practise(page, "learn", "g5-passage");
      const main = page.locator("#main");
      for (let part = 1; part <= 10; part++) {
        await expect(main.locator(".progress-count")).toContainText(`part ${part} of 10`);
        if (part > 1) {
          await expect(main.locator(".extract-ask")).toBeFocused();
          await expect.poll(() => inView(page, "#main .extract-music .staff")).toBe(true);
          await expect.poll(() => inView(page, "#main .extract-ask")).toBe(true);
        }
        await main.locator(".choice").first().click();
        if (part < 10) await main.locator(".extract-next").click();
      }
      await expect(main.locator(".reveal")).toContainText(/All 10 right|\d of 10 right/);
      await expect.poll(() => inView(page, "#main .extract-music .staff")).toBe(true);
      await expect.poll(() => inView(page, "#main .extract-tab")).toBe(true);
      await main.getByRole("tab", { name: /^Part 1,/ }).click();
      await expect.poll(() => inView(page, "#main .extract-music .staff")).toBe(true);
    });
  }

  test("put the way to the lesson on a line below the verdict", async ({ page }) => {
    // Keeps hold of the questions asked, so that every part can be answered correctly.
    await page.route("**/src/ui/quiz/extract.js", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace("claims: function (q) {", "claims: function (q) { if (q.extract) window.asked = q;");
      await route.fulfill({ response, body });
    });
    await page.setViewportSize({ width: 820, height: 1180 });
    await practise(page, "learn", "g5-passage");
    const main = page.locator("#main");
    const total = await main.locator(".extract-tab").count();
    for (let part = 0; part < total; part++) {
      await main.locator(".extract-part").evaluate((box, i) => {
        const { answer } = /** @type {any} */ (window).asked.extract.parts[i];
        const right = [...box.querySelectorAll(".choice")].find((b) => /** @type {any} */ (b)._choice === answer);
        /** @type {HTMLElement} */ (right).click();
      }, part);
      if (part < total - 1) await main.locator(".extract-next").click();
    }
    const verdict = main.locator(".reveal .ok");
    await expect(verdict).toHaveText(`✓ All ${total} right`);
    const above = await verdict.boundingBox();
    const link = await main.locator(".reveal .dig-deeper").boundingBox();
    expect(link.y).toBeGreaterThanOrEqual(above.y + above.height);
  });

  test("play the music only when asked", async ({ page }) => {
    await practise(page, "learn", "g5-passage");
    await page.waitForTimeout(300);
    expect((await audioState(page)).starts).toBe(0);
    await page.locator("#main .extract-music").getByRole("button", { name: "Hear it" }).click();
    await expect.poll(async () => (await audioState(page)).starts, { timeout: 15000 }).toBeGreaterThan(5);
  });
});

test.describe("a skill that keeps being missed", () => {
  const id = "notation.rewrite.clef.g4";
  const card = [6, 5, 4, 3, 2].reduce((c, ago) => srs.update(c, { correct: false, now: Date.now() - ago * srs.DAY }), srs.defaultCard());
  test.use({ savedState: learner({ srs: { [id]: card }, totalAnswered: 5 }), viewport: { width: 390, height: 500 } });

  test("shows its offer of a lesson at the top of the screen, above a staff to write on", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Practise theory" }).click();
    await expect(page.locator("#main .note-slot:focus")).toBeAttached();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect(page.locator("#main .stuck-note")).toBeInViewport({ ratio: 1 });
  });
});

test.describe("a level check on a phone", () => {
  test.use({ viewport: { width: 390, height: 640 } });

  test("starts a question to write on the staff at the top of the page", async ({ page }) => {
    const editor = page.locator("#main .build-actions");
    const skip = page.locator("#main .placement-skip");
    await open(page, "placement");
    // Which questions come up is random, so checks are begun until one asks for writing.
    for (let checks = 0; checks < 15 && !await editor.count(); checks++) {
      await page.reload();
      await expect(skip).toBeVisible();
      while (await skip.count() && !await editor.count()) {
        await page.locator("#main .choice").first().click();
        await page.getByRole("button", { name: "Next", exact: true }).click();
      }
    }
    await expect(page.locator("#main .placement-view :focus")).toBeAttached();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  });
});
