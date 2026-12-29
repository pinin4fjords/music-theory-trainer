// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, learner, open, test } from "./fixtures.js";

test.use({ savedState: learner({ settings: { grade: 6 } }) });
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const start = async (page, name) => {
  await open(page, "learn/g6-melody-write");
  await page.locator("#main").getByRole("button", { name }).click();
};

for (const [width, height] of [[390, 844], [820, 1180], [1280, 900]]) {
  test(`an eight-bar melody is planned, written and marked at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, /eight-bar melody/);
    const editor = page.locator("#main .staff-editor");
    await expect(editor.locator(".melody-plan")).toBeVisible();
    await editor.getByLabel("Highest note").selectOption("6");
    await editor.getByLabel("Speed").selectOption("Allegretto");
    await shot(page, `editor-${width}`);

    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.locator("#main .retry-hint")).toContainText("Every note you have added is");
    await expect(editor.getByLabel("Speed")).toHaveValue("Allegretto");
    const first = editor.locator(".note-slot.active");
    const before = await first.getAttribute("aria-label");
    await page.getByRole("button", { name: "Move up a line or space" }).click();
    await expect(first).not.toHaveAttribute("aria-label", before);
    await shot(page, `hint-${width}`);
    await page.getByRole("button", { name: "Show me the answer" }).click();
    await expect(page.locator("#main .reveal")).toContainText("one of many melodies");
    await expect(page.locator("#main .self-review")).toHaveCount(0);
    await shot(page, `reveal-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("a melody that does what was asked is praised for that, then judged by its writer", async ({ page }) => {
  await start(page, /four-bar answer/);
  const editor = page.locator("#main .staff-editor");
  const [, tonic] = /closes in ([A-G])/.exec(await page.locator("#main .quiz-prompt").innerText());
  const slots = editor.locator(".note-slot");
  await page.getByRole("button", { name: "Move up a line or space" }).click();
  // Every other note goes up a step, so that there is a line to hear.
  const active = editor.locator(".note-slot.active");
  const isLast = async () => (await active.getAttribute("data-col")) === (await slots.last().getAttribute("data-col"));
  for (let i = 0; !(await isLast()); i += 1) {
    await page.getByRole("button", { name: "Next note", exact: true }).click();
    if (i % 2 && !(await isLast())) await page.getByRole("button", { name: "Move up a line or space" }).click();
  }
  const last = () => slots.last().getAttribute("aria-label");
  for (let i = 0; i < 7 && !(await last()).startsWith(tonic); i += 1) {
    await page.getByRole("button", { name: "Move up a line or space" }).click();
  }
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.locator("#main .reveal")).toContainText("Your melody does what was asked");
  const [tick] = await page.locator("#main .self-review").getByRole("checkbox").all();
  await tick.check();
  await expect(tick).toBeChecked();
  await shot(page, "review");
});

test("a melody part-written is there after a reload", async ({ page }) => {
  await start(page, /eight-bar melody/);
  const labels = () => page.locator("#main .note-slot").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  await page.locator("#main").getByLabel("Speed").selectOption("Andante");
  await page.getByRole("button", { name: "Move up a line or space" }).click();
  const written = await labels();
  await page.reload();
  await page.getByRole("button", { name: /resume|carry on|continue/i }).first().click();
  await expect(page.locator("#main").getByLabel("Speed")).toHaveValue("Andante");
  await expect.poll(labels).toEqual(written);
});
