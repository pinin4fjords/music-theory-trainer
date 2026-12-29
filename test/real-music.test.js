// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The files of real music: never needed to start the app, and small enough for a tablet.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { importGraph, root } from "./shipped-files.js";

const FILES = ["src/content/aural/excerpts-data.js", "src/content/aural/excerpts-analysed.js", "src/content/data/scores.js", "src/content/data/extracts.js"];

describe("the real music", () => {
  it("is not loaded at startup", () => {
    const loaded = importGraph({ atStartup: true });
    expect(loaded.has("src/content/real-music.js")).toBe(true);
    expect(FILES.filter((f) => loaded.has(f))).toEqual([]);
    expect(FILES.filter((f) => !importGraph().has(f))).toEqual([]);
  });

  // The raw size bounds the time to parse and the memory taken; the size compressed, the download.
  it("stays within its size budget", () => {
    const files = FILES.map((f) => fs.readFileSync(path.join(root, f)));
    files.forEach((b, i) => expect(b.length, FILES[i]).toBeLessThan(2 * 1024 * 1024));
    expect(files.reduce((sum, b) => sum + zlib.gzipSync(b).length, 0)).toBeLessThan(600 * 1024);
  });
});

describe("a collection that can't be loaded", () => {
  afterEach(() => { vi.doUnmock("../src/content/data/scores.js"); vi.doUnmock("../src/content/aural/excerpts-data.js"); });
  const loadWithout = async (file) => {
    vi.resetModules();
    vi.doMock(file, () => { throw new Error("offline"); });
    const { default: realMusic } = await import("../src/content/real-music.js");
    expect(() => realMusic.data()).toThrow(/before it had loaded/);
    await realMusic.load();
    return realMusic;
  };

  it("leaves the excerpts when it is the scores", async () => {
    const realMusic = await loadWithout("../src/content/data/scores.js");
    expect([realMusic.failed(), realMusic.failed("scores"), realMusic.failed("excerpts")]).toEqual([true, true, false]);
    expect(realMusic.data().scores.SCORES).toEqual([]);
    expect(realMusic.data().plain.EXCERPTS.length).toBeGreaterThan(0);
  });

  it("is missing whole when it is half of the excerpts", async () => {
    const realMusic = await loadWithout("../src/content/aural/excerpts-data.js");
    expect([realMusic.failed("scores"), realMusic.failed("excerpts")]).toEqual([false, true]);
    expect([realMusic.data().plain.EXCERPTS, realMusic.data().analysed.EXCERPTS]).toEqual([[], []]);
  });
});
