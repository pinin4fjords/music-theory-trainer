// The files of real music: never needed to start the app, and small enough for a tablet.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const FILES = ["content/aural/excerpts-data.js", "content/aural/excerpts-analysed.js", "content/data/scores.js"].map((f) => path.join(SRC, f));

// Every module that loads before the app can start, from main.js.
function atStartup(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = fs.readFileSync(file, "utf8");
  for (const [, from] of text.matchAll(/^(?:import|export)\s[^;]*?["'](\.[^"']+)["'];?$/gm)) atStartup(path.resolve(path.dirname(file), from), seen);
  return seen;
}

describe("the real music", () => {
  it("is not loaded at startup", () => {
    const loaded = atStartup(path.join(SRC, "main.js"));
    expect(loaded.has(path.join(SRC, "content/real-music.js"))).toBe(true);
    expect(FILES.filter((f) => loaded.has(f))).toEqual([]);
  });

  // The raw size bounds the time to parse and the memory taken; the size compressed, the download.
  it("stays within its size budget", () => {
    const files = FILES.map((f) => fs.readFileSync(f));
    files.forEach((b, i) => expect(b.length, FILES[i]).toBeLessThan(2 * 1024 * 1024));
    expect(files.reduce((sum, b) => sum + zlib.gzipSync(b).length, 0)).toBeLessThan(600 * 1024);
  });

  it("is all there or all missing", async () => {
    vi.resetModules();
    vi.doMock("../src/content/data/scores.js", () => { throw new Error("offline"); });
    const { default: realMusic } = await import("../src/content/real-music.js");
    expect(realMusic.settled()).toBe(false);
    await realMusic.load();
    expect(realMusic.failed()).toBe(true);
    const { plain, analysed, scores } = realMusic.data();
    expect([plain.EXCERPTS, analysed.EXCERPTS, scores.SCORES]).toEqual([[], [], []]);
    vi.doUnmock("../src/content/data/scores.js");
  });
});
