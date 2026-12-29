// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import C from "../src/ui/components.js";
import notation from "../src/notation.js";
import dailyMotifs from "../src/content/daily-motifs.js";
import storage from "../src/core/storage.js";
import momentStaves from "../src/ui/moment-staves.js";

const DAY = 86400000;

function context(now = Date.now()) {
  return { C, now: () => now, audio: { events: vi.fn(), after: vi.fn(), isPlaying: () => false, isReady: () => true } };
}

describe("the day's opening", () => {
  it("changes at midnight, and goes through them all before one returns", () => {
    const morning = new Date(2026, 2, 14, 8).getTime(), night = new Date(2026, 2, 14, 23, 59).getTime();
    expect(dailyMotifs.of(night)).toBe(dailyMotifs.of(morning));
    const run = dailyMotifs.all.map((_, i) => dailyMotifs.of(morning + i * DAY));
    expect(new Set(run).size).toBe(dailyMotifs.all.length);
  });

  it("is named only once it has been played", () => {
    const ctx = context();
    const box = momentStaves.motif(ctx);
    const { title, sound, beatSec } = dailyMotifs.of(ctx.now());
    expect(box.textContent).not.toContain(title);
    expect(box.innerHTML).not.toContain(title);
    box.querySelector("button").click();
    expect(ctx.audio.events).toHaveBeenCalledWith(sound, beatSec);
    expect(box.querySelector(".daily-motif-name").textContent).toBe(title);
  });

  it.each(dailyMotifs.all.map((m) => [m.title, m]))("%s is drawn with a note for each sound", async (_, { spec, sound }) => {
    const host = C.el(`<div>${notation.staffHTML(spec)}</div>`);
    await notation.hydrate(host);
    expect(host.querySelector(".staff-failed")).toBeNull();
    expect(host.querySelectorAll(".staff-sounding")).toHaveLength(sound.length);
  });
});

describe("a session as a tune", () => {
  const draw = async (results) => {
    const ctx = context();
    const node = momentStaves.session(ctx, results);
    await notation.hydrate(node);
    return { ctx, node, crossed: [...node.querySelectorAll(".staff-sounding")].map((note) => note.classList.contains("staff-crossed")) };
  };

  it("has a note for each answer, and crosses the wrong ones", async () => {
    const { node, crossed } = await draw([true, false, true, true, false]);
    expect(crossed).toEqual([false, true, false, false, true]);
    expect(node.querySelector(".staff").getAttribute("aria-label")).toBe("Your session as a tune: 5 notes, 2 crossed");
  });

  it.each(storage.SESSION_LENGTHS)("has a note to draw and play for every answer of a session of %i", async (length) => {
    const answers = Array.from({ length }, (_, i) => i > 0 && i < length - 1);
    const { ctx, node, crossed } = await draw(answers);
    expect(crossed).toEqual(answers.map((right) => !right));
    node.querySelector("button").click();
    const [sound] = ctx.audio.events.mock.calls[0];
    expect(sound.filter((e) => e.notes.length === 1)).toHaveLength(length);
  });

  it.each([[10, []], [17, [3, 7, 11, 15]], [18, [3, 7, 11, 15, 17]], [20, [3, 7, 11, 15, 19]]])("fits %i notes on one stave, with beams that end at %j", async (length, ends) => {
    const { node } = await draw(Array(length).fill(true));
    expect(node.querySelectorAll(".staff")).toHaveLength(1);
    expect([...node.querySelectorAll(".vf-beam")].map((beam) => Number(beam.style.getPropertyValue("--nth")))).toEqual(ends);
  });

  it.each([
    ["too few answers", Array(4).fill(true)],
    ["most answers wrong", [true, true, false, false, false]],
  ])("is not made from %s", (_, results) => {
    expect(momentStaves.session(context(), results)).toBeNull();
  });

  it("plays its cadence alone only if the piano is ready", () => {
    const ctx = context();
    momentStaves.cadence(ctx);
    expect(ctx.audio.events).toHaveBeenCalledOnce();
    ctx.audio.isReady = () => false;
    momentStaves.cadence(ctx);
    expect(ctx.audio.events).toHaveBeenCalledOnce();
  });

  it("plays the tune and then a cadence", async () => {
    const { ctx, node } = await draw(Array(6).fill(true));
    node.querySelector("button").click();
    const [sound] = ctx.audio.events.mock.calls[0];
    expect(sound.map((e) => e.notes.length)).toEqual([1, 1, 1, 1, 1, 1, 4, 4]);
    expect(sound.map((e) => e.at)).toEqual([0, 1, 2, 3, 4, 5, 6, 8.5]);
  });
});

describe("the launch screens", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const linked = [...html.matchAll(/"apple-touch-startup-image".*?href="([^"]+)"/g)].map(([, href]) => href);

  it("are each the size of the screen that asks for it", () => {
    const links = [...html.matchAll(/device-width: (\d+)px\) and \(device-height: (\d+)px\).*?ratio: (\d)\) and \(orientation: (\w+)\)" href="([^"]+)"/g)];
    expect(links).toHaveLength(linked.length);
    links.forEach(([, w, h, ratio, way, href]) => {
      const png = fs.readFileSync(href), size = [w * ratio, h * ratio];
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], href).toEqual(way === "portrait" ? size : size.reverse());
    });
  });

  it("are all in the folder that the site is packaged with", () => {
    expect(linked.map((href) => href.replace("icons/launch/", "")).sort()).toEqual(fs.readdirSync("icons/launch").sort());
  });
});
