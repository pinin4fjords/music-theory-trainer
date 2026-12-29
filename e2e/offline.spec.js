// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The service worker works only in a packaged site, so these tests package and serve one.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test as base, expect, open, playButton } from "./fixtures.js";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };

const test = base.extend({
  // Playwright requires a destructured first argument.
  // eslint-disable-next-line no-empty-pattern
  packaged: [async ({}, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "motif-e2e-"));
    execFileSync(process.execPath, ["scripts/package-site.mjs", path.join(dir, "site")]);
    await use(path.join(dir, "site"));
    fs.rmSync(dir, { recursive: true, force: true });
  }, { scope: "worker" }],

  site: async ({ packaged }, use) => {
    const changed = new Map();
    const read = (file) => changed.get(file) ?? fs.readFileSync(path.join(packaged, file), "utf8");
    const site = {
      asked: [],
      stalled: false,
      /** Publishes a later build in which `edits` (file to a function of its text) apply. */
      release(edits) {
        const files = JSON.parse(read("files.json"));
        const listed = JSON.stringify(files);
        for (const [file, edit] of Object.entries(edits)) {
          changed.set(file, edit(read(file)));
          files.shell[file] = createHash("sha256").update(changed.get(file)).digest("hex").slice(0, 16);
        }
        files.date = new Date(Date.parse(files.date) + 60000).toISOString();
        changed.set("sw.js", read("sw.js").replace(listed, () => JSON.stringify(files)));
        changed.set("files.json", JSON.stringify(files));
      },
    };
    const server = http.createServer((req, res) => {
      const file = new URL(req.url, "http://localhost").pathname.slice(1) || "index.html";
      site.asked.push(file);
      if (site.stalled) return;
      const at = path.join(packaged, file);
      if (!changed.has(file) && !fs.existsSync(at)) return res.writeHead(404).end();
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "text/plain", "Cache-Control": "no-cache" });
      res.end(changed.get(file) ?? fs.readFileSync(at));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    site.url = `http://127.0.0.1:${server.address().port}/`;
    await use(site);
    server.closeAllConnections();
    server.close();
  },

  baseURL: async ({ site }, use) => use(site.url),
});

test.use({ serviceWorkers: "allow" });

async function install(page) {
  await open(page);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe("activated");
}

const mark = (text) => text + "\n(globalThis.__marks ||= []).push(import.meta.url.split('/').pop());\n";
const marks = (page) => page.evaluate(() => (globalThis.__marks || []).sort());

test("once loaded, the app and its lazily loaded files work offline", async ({ page, context }) => {
  await install(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#main h1").first()).toBeVisible();
  await open(page, "play/scales-chords");
  await expect(page.locator("#main .staff svg").first()).toBeVisible();
  await playButton(page, "Play").click();
  await expect.poll(() => page.evaluate(() => typeof window.WebAudioFontPlayer), { timeout: 15000 }).toBe("function");
});

test("a launch checks one file, and runs a whole new build when there is one", async ({ page, site }) => {
  await install(page);
  site.asked = [];
  await page.reload();
  await expect(page.locator("#main h1").first()).toBeVisible();
  expect(site.asked.filter((file) => file !== "sw.js")).toEqual(["files.json"]);

  site.release({ "src/main.js": mark, "src/music.js": mark });
  site.asked = [];
  await page.reload();
  await expect(page.locator("#main h1").first()).toBeVisible();
  expect(await marks(page)).toEqual(["main.js", "music.js"]);
  expect(new Set(site.asked.filter((file) => file !== "sw.js"))).toEqual(new Set(["files.json", "src/main.js", "src/music.js"]));
});

test("a site that never answers holds the app up once, not once for each file", async ({ page, site }) => {
  await install(page);
  site.release({ "src/main.js": mark });
  site.stalled = true;
  await page.reload();
  await expect(page.locator("#main h1").first()).toBeVisible({ timeout: 4000 });
  expect(await marks(page)).toEqual([]);
});
