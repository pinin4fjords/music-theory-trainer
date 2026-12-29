// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import update from "../src/ui/app/update.js";
import { read, root, shipped } from "./shipped-files.js";

class FakeWorker extends EventTarget {
  state = "installing";
  become(state) { this.state = state; this.dispatchEvent(new Event("statechange")); }
}

function setup(registration) {
  const win = {
    fetch: vi.fn(),
    location: { reload: vi.fn() },
    navigator: registration === undefined ? {} : { serviceWorker: { getRegistration: async () => registration } },
  };
  return { win, app: update.create({ win, running: { id: "aaaaaaa", date: "2026-12-27T08:00:00Z" } }) };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("refreshing the app", () => {
  afterEach(() => vi.useRealTimers());

  it.each(["activated", "redundant"])("reloads once the new service worker is %s", async (state) => {
    const worker = new FakeWorker();
    const { win, app } = setup({ update: async () => {}, installing: worker });
    const done = app.refresh();
    await tick();
    expect(win.location.reload).not.toHaveBeenCalled();
    worker.become(state);
    await done;
    expect(win.location.reload).toHaveBeenCalledOnce();
  });

  it.each([
    ["no newer service worker", { update: async () => {}, installing: null, waiting: null }],
    ["no connection", { update: async () => { throw new TypeError("offline"); } }],
    ["no registration", null],
    ["no service worker support", undefined],
  ])("reloads with %s", async (_, registration) => {
    const { win, app } = setup(registration);
    await app.refresh();
    expect(win.location.reload).toHaveBeenCalledOnce();
  });

  it("reloads in the end on a stalled connection", async () => {
    vi.useFakeTimers();
    const { win, app } = setup({ update: () => new Promise(() => {}) });
    app.refresh();
    await vi.advanceTimersByTimeAsync(20000);
    expect(win.location.reload).toHaveBeenCalledOnce();
  });
});

describe("the site's build", () => {
  it("is read past every cache, and an error page is not a build", async () => {
    const { win, app } = setup();
    win.fetch.mockResolvedValueOnce(new Response('{"id":"bbbbbbb"}'));
    expect(await app.latest()).toEqual({ id: "bbbbbbb" });
    expect(win.fetch).toHaveBeenCalledWith("version.json", { cache: "no-store" });
    win.fetch.mockResolvedValueOnce(new Response("{}", { status: 404 }));
    await expect(app.latest()).rejects.toThrow("404");
  });

  it("is left to the network by the service worker", () => {
    expect(read("sw.js")).not.toContain("version.json");
  });
});

describe("the packaged site", () => {
  let dir;
  const site = (file) => path.join(dir, "site", file);
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "motif-site-"));
    execFileSync(process.execPath, [path.join(root, "scripts/package-site.mjs"), path.join(dir, "site")]);
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("carries one build id in the app, version.json and sw.js", async () => {
      const published = JSON.parse(fs.readFileSync(site("version.json"), "utf8"));
    expect(published.id).toMatch(/^[0-9a-f]{7,}$/);
    expect(new Date(published.date).getTime()).toBeGreaterThan(0);
    const { default: running } = await import(/* @vite-ignore */ pathToFileURL(site("src/core/build.js")).href);
    expect(running).toEqual(published);
    expect(fs.readFileSync(site("sw.js"), "utf8")).toContain(published.id);
  });

  it("lists every app file the page or a lazy loader can request, by its published contents", () => {
    const { shell, onUse, id } = JSON.parse(fs.readFileSync(site("files.json"), "utf8"));
    expect(fs.readFileSync(site("sw.js"), "utf8")).toContain(`"id":"${id}"`);
    const linked = [...read("index.html").matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map((m) => m[1])
      .filter((url) => !/^https?:/.test(url) && !url.startsWith("icons/launch/"));
    const instruments = fs.readdirSync(path.join(root, "src/vendor/instruments")).map((file) => "src/vendor/instruments/" + file);
    const vendored = fs.readdirSync(path.join(root, "src/vendor")).filter((file) => file.endsWith(".js")).map((file) => "src/vendor/" + file);
    expect(Object.keys(shell)).toEqual(expect.arrayContaining(["index.html", ...linked, ...shipped, ...vendored]));
    expect(Object.keys(onUse).sort()).toEqual(instruments.sort());
    for (const [file, hash] of Object.entries({ ...shell, ...onUse })) {
      expect(createHash("sha256").update(fs.readFileSync(site(file))).digest("hex").startsWith(hash), file).toBe(true);
    }
  });

  it("has the files search engines and link previews ask for at its top level", () => {
    for (const file of ["robots.txt", "sitemap.xml", "preview.png"]) expect(fs.existsSync(site(file)), file).toBe(true);
  });
});
