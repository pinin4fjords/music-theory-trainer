// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync } from "node:fs";
import { createHash, webcrypto } from "node:crypto";
import path from "node:path";
import vm from "node:vm";
import main from "../src/main.js";
import { read, root } from "./shipped-files.js";

const { registerServiceWorker } = main;

const SCOPE = "https://example.test/app/";
const INSTRUMENT = "src/vendor/instruments/flute.js";

class FakeCache {
  constructor() { this.entries = new Map(); }
  key(req) { return typeof req === "string" ? req : req.url; }
  async put(req, res) { this.entries.set(this.key(req), res); }
  async match(req) { const r = this.entries.get(this.key(req)); return r ? r.clone() : undefined; }
  async keys() { return [...this.entries.keys()].map((url) => new Request(url)); }
  async delete(req) { return this.entries.delete(this.key(req)); }
}

const hashOf = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** A build whose files each say which version they are. `versions` overrides the ones that differ. */
function makeBuild(day, versions = {}) {
  const texts = { "index.html": "page 1", "src/a.js": "a 1", "src/b.js": "b 1", [INSTRUMENT]: "flute 1", ...versions };
  const hashes = (wanted) => Object.fromEntries(Object.entries(texts).filter(([file]) => wanted(file)).map(([file, text]) => [file, hashOf(text)]));
  return {
    texts,
    listing: { id: "build" + day, date: `2026-12-${day}T08:00:00Z`, shell: hashes((f) => f !== INSTRUMENT), onUse: hashes((f) => f === INSTRUMENT) },
  };
}

const OLD = makeBuild(10);
const NEW = makeBuild(11, { "index.html": "page 2", "src/a.js": "a 2", "src/new.js": "new 2" });

/** One browser: its storage and open pages outlive any one worker. */
function browser() {
  const stores = new Map();
  const caches = {
    async open(name) { if (!stores.has(name)) stores.set(name, new FakeCache()); return stores.get(name); },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
  const site = { build: OLD, online: true, stalled: () => false, stale: {}, asked: [] };
  const fetch = vi.fn(async (req, { signal } = {}) => {
    const file = (typeof req === "string" ? req : req.url).slice(SCOPE.length);
    site.asked.push(file);
    if (!site.online) throw new TypeError("Failed to fetch");
    if (site.stalled(file)) {
      await new Promise((_, reject) => { if (signal) signal.addEventListener("abort", () => reject(new Error("aborted"))); });
    }
    if (file === "files.json") return new Response(JSON.stringify(site.build.listing));
    const text = site.stale[file] || site.build.texts[file];
    return text === undefined ? new Response("missing", { status: 404 }) : new Response(text);
  });
  const open = new Set();

  function start(build) {
    const handlers = {};
    const self = {
      location: { href: SCOPE + "sw.js" },
      addEventListener: (type, fn) => { handlers[type] = fn; },
      skipWaiting: vi.fn(async () => {}),
      clients: { claim: vi.fn(async () => {}), matchAll: async () => [...open].map((id) => ({ id })) },
    };
    const source = read("sw.js").replace("const BUILD = null;", `const BUILD = ${JSON.stringify(build && build.listing)};`);
    const context = vm.createContext({
      self, caches, fetch, URL, Request, Response, AbortController, crypto: webcrypto,
      setTimeout: (...a) => setTimeout(...a), clearTimeout: (id) => clearTimeout(id),
    });
    vm.runInContext(source, context);

    async function lifecycle(type) {
      let done;
      handlers[type]({ waitUntil: (p) => { done = p; } });
      await done;
    }
    let held;
    async function ask(request, ids) {
      let response;
      const pending = [];
      handlers.fetch({ request, ...ids, respondWith: (p) => { response = p; }, waitUntil: (p) => pending.push(p) });
      if (!response) return undefined;
      held = Promise.all(pending);
      return (await response).text();
    }
    return {
      self, handlers, lifecycle,
      /** Settles once the last request no longer keeps the worker busy. */
      idle: () => held,
      async install() { await lifecycle("install"); await lifecycle("activate"); },
      /** Opens a page, as the browser does: the navigation names the page it will become. */
      async launch(id, { url = SCOPE, named = true } = {}) {
        const text = await ask({ url, method: "GET", mode: "navigate" }, { clientId: "", resultingClientId: named ? id : undefined });
        open.add(id);
        return text;
      },
      get: (id, file, init) => ask(new Request(new URL(file, SCOPE), init), { clientId: id }),
    };
  }

  const keysIn = (name) => [...stores].filter(([key]) => key.includes(name)).flatMap(([, store]) => [...store.entries.keys()]).map((url) => url.slice(SCOPE.length));
  const stored = () => keysIn("shell");
  const pages = () => keysIn("pages").map((key) => key.replace("?page=", ""));
  return { site, stores, open, start, stored, pages };
}

async function installed() {
  const b = browser();
  const worker = b.start(OLD);
  await worker.install();
  b.site.asked = [];
  return { ...b, worker };
}

describe("service worker install", () => {
  it("stores the shell and takes control, leaving instruments until they are used", async () => {
    const { worker, stored } = await installed();
    expect(stored().map((key) => key.split("?")[0]).sort()).toEqual(Object.keys(OLD.listing.shell).sort());
    expect(worker.self.skipWaiting).toHaveBeenCalled();
    expect(worker.self.clients.claim).toHaveBeenCalled();
  });

  it("fetches only the files a new build changed", async () => {
    const { site, start } = await installed();
    site.build = NEW;
    await start(NEW).install();
    expect(site.asked.sort()).toEqual(["index.html", "src/a.js", "src/new.js"]);
  });

  it("fails rather than store a file from another build", async () => {
    const { site, start, stored } = await installed();
    const before = stored().sort();
    site.build = NEW;
    site.stale = { "src/a.js": "a 1" };
    await expect(start(NEW).install()).rejects.toThrow("src/a.js is from another build");
    expect(stored()).toEqual(expect.arrayContaining(before));
    expect(stored()).not.toContain("src/a.js?hash=" + NEW.listing.shell["src/a.js"]);
  });

  it("in a working copy replaces a packaged worker and leaves every request to the network", async () => {
    const { stores, start } = await installed();
    const worker = start(null);
    await worker.install();
    expect(worker.self.skipWaiting).toHaveBeenCalled();
    expect([...stores.keys()]).toEqual([]);
    expect(worker.handlers.fetch).toBeUndefined();
  });
});

describe("opening the app", () => {
  it("asks the site once, and serves an unchanged build from the device", async () => {
    const { site, worker } = await installed();
    expect(await worker.launch("p")).toBe("page 1");
    expect(await worker.get("p", "src/a.js")).toBe("a 1");
    expect(await worker.get("p", "src/b.js")).toBe("b 1");
    expect(site.asked).toEqual(["files.json"]);
  });

  it("opens on a newer build, fetching only what changed", async () => {
    const { site, worker } = await installed();
    site.build = NEW;
    expect(await worker.launch("p")).toBe("page 2");
    expect(await worker.get("p", "src/a.js")).toBe("a 2");
    expect(await worker.get("p", "src/b.js")).toBe("b 1");
    expect(await worker.get("p", "src/new.js")).toBe("new 2");
    expect(site.asked.sort()).toEqual(["files.json", "index.html", "src/a.js", "src/new.js"]);
  });

  it.each([
    ["the site is offline", (site) => { site.online = false; }],
    ["a changed file is still served in its old form", (site) => { site.stale = { "src/a.js": "a 1" }; }],
    ["a changed file is missing", (site) => { site.build = { ...NEW, texts: { ...NEW.texts, "src/a.js": undefined } }; }],
    ["the list is unreadable", (site) => { site.build = { listing: "nonsense", texts: {} }; }],
    ["the list is an older build's", (site) => { site.build = makeBuild("09", { "index.html": "page 0", "src/a.js": "a 0" }); }],
  ])("keeps to the whole stored build when %s", async (_, change) => {
    const { site, worker } = await installed();
    site.build = NEW;
    change(site);
    expect(await worker.launch("p")).toBe("page 1");
    expect(await worker.get("p", "src/a.js")).toBe("a 1");
  });

  it("answers any query or hash with index.html", async () => {
    const { worker } = await installed();
    expect(await worker.launch("p", { url: SCOPE + "?utm=x#learn/g4-key-signatures" })).toBe("page 1");
    expect(await worker.launch("q", { url: SCOPE + "index.html" })).toBe("page 1");
  });

  it("opens on the worker's own build in a browser that does not name the page", async () => {
    const { site, worker } = await installed();
    site.build = NEW;
    expect(await worker.launch("p", { named: false })).toBe("page 1");
    expect(await worker.get("p", "src/a.js")).toBe("a 1");
  });

  it("offline, opens on the newest build a page has had, even before its worker is here", async () => {
    const { site, worker } = await installed();
    site.build = NEW;
    await worker.launch("p");
    site.online = false;
    expect(await worker.launch("q")).toBe("page 2");
    expect(await worker.get("q", "src/a.js")).toBe("a 2");
  });

  it("follows the site back to an older build once that build's worker takes over", async () => {
    const { site, worker, start } = await installed();
    site.build = NEW;
    await worker.launch("p");
    site.build = OLD;
    const back = start(OLD);
    await back.install();
    expect(await back.launch("q")).toBe("page 1");
  });

  describe("on a stalled connection", () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
    afterEach(() => vi.useRealTimers());

    it.each([
      ["the list", (file) => file === "files.json", 1500],
      ["a changed file", (file) => file === "src/a.js", 3000],
    ])("opens on the whole stored build when %s does not arrive", async (_, stalled, wait) => {
      const { site, worker } = await installed();
      site.build = NEW;
      site.stalled = stalled;
      const page = worker.launch("p");
      await vi.waitFor(() => expect(site.asked.some(stalled)).toBe(true));
      await vi.advanceTimersByTimeAsync(wait);
      expect(await page).toBe("page 1");
      expect(await worker.get("p", "src/a.js")).toBe("a 1");
    });
  });
});

describe("an open page", () => {
  it("keeps to its build when a newer worker takes over", async () => {
    const { site, worker, start } = await installed();
    await worker.launch("p");
    site.build = NEW;
    const next = start(NEW);
    await next.install();
    expect(await next.get("p", "src/a.js")).toBe("a 1");
    expect(await next.launch("q")).toBe("page 2");
    expect(await next.get("q", "src/a.js")).toBe("a 2");
  });

  it.each([
    ["opened in a browser that does not name the page", async ({ worker }) => {
      await worker.launch("p", { named: false });
      await worker.get("p", "src/b.js");
    }],
    ["opened before there was a worker", async ({ open, worker }) => {
      open.add("p");
      await worker.lifecycle("activate");
    }],
  ])("keeps to its build when %s", async (_, openPage) => {
    const b = await installed();
    await openPage(b);
    b.site.build = NEW;
    const next = b.start(NEW);
    await next.install();
    expect(await next.get("p", "src/a.js")).toBe("a 1");
  });

  it.each([true, false])("holds off a newer worker while it loads (page named: %s)", async (named) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { worker } = await installed();
      await worker.launch("p", { named });
      const idle = vi.fn();
      worker.idle().then(idle);
      await vi.advanceTimersByTimeAsync(9000);
      expect(idle).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1500);
      await vi.waitFor(() => expect(idle).toHaveBeenCalled());
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps to a newer build than the worker's when the browser restarts the worker", async () => {
    const { site, worker, start } = await installed();
    site.build = NEW;
    await worker.launch("p");
    site.online = false;
    expect(await start(OLD).get("p", "src/a.js")).toBe("a 2");
  });

  it("keeps an instrument for offline use once it has been used", async () => {
    const { site, worker } = await installed();
    await worker.launch("p");
    expect(await worker.get("p", INSTRUMENT)).toBe("flute 1");
    await worker.lifecycle("activate");
    site.online = false;
    expect(await worker.get("p", INSTRUMENT)).toBe("flute 1");
  });

  it("gets whatever the site has for a file its build has lost", async () => {
    const { site, stores, worker } = await installed();
    await worker.launch("p");
    stores.forEach((store) => store.entries.clear());
    site.stale = { "src/a.js": "a 3" };
    expect(await worker.get("p", "src/a.js")).toBe("a 3");
    site.online = false;
    await expect(worker.get("p", "src/b.js")).rejects.toThrow("Failed to fetch");
  });

  it("reaches the network for files outside the build, and other sites directly", async () => {
    const { site, worker } = await installed();
    site.build = { ...OLD, texts: { ...OLD.texts, "version.json": "{}" } };
    expect(await worker.get("p", "version.json")).toBe("{}");
    expect(await worker.get("p", "https://api.github.com/gists")).toBeUndefined();
    expect(await worker.get("p", "https://example.test/other-app/index.html")).toBeUndefined();
    expect(await worker.get("p", "index.html", { method: "POST", body: "x" })).toBeUndefined();
  });
});

describe("what is kept", () => {
  it("drops older app caches but leaves other caches alone", async () => {
    const { stores, start } = browser();
    stores.set("motif-shell-v0", new FakeCache());
    stores.set("another-app", new FakeCache());
    await start(OLD).install();
    expect(stores.has("motif-shell-v0")).toBe(false);
    expect(stores.has("another-app")).toBe(true);
  });

  it("drops an old build's files once no open page uses them", async () => {
    const { site, open, worker, start, stored } = await installed();
    await worker.launch("p");
    site.build = NEW;
    const next = start(NEW);
    await next.install();
    const old = "src/a.js?hash=" + OLD.listing.shell["src/a.js"];
    expect(stored()).toContain(old);
    open.delete("p");
    await start(NEW).lifecycle("activate");
    expect(stored()).not.toContain(old);
    expect(stored()).toHaveLength(Object.keys(NEW.listing.shell).length);
  });

  it("forgets pages that have closed when another opens", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { open, worker, start, pages } = await installed();
      await worker.launch("p");
      open.delete("p");
      const restarted = start(OLD);
      await restarted.launch("q");
      await vi.advanceTimersByTimeAsync(10000);
      await restarted.idle();
      expect(pages()).toEqual(["q"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("web app manifest", () => {
  it("installs at the app root with icons that exist", () => {
    const manifest = JSON.parse(read("manifest.webmanifest"));
    expect(manifest).toMatchObject({ start_url: "./", scope: "./", display: "standalone" });
    for (const icon of manifest.icons) expect(existsSync(path.join(root, icon.src)), icon.src).toBe(true);
  });
});

describe("registerServiceWorker", () => {
  const nav = () => ({ serviceWorker: { register: vi.fn(() => Promise.resolve()) } });

  it("registers over http(s)", () => {
    const n = nav();
    registerServiceWorker(n, { protocol: "https:" });
    expect(n.serviceWorker.register).toHaveBeenCalledWith("sw.js");
  });

  it("skips file:// and browsers without service workers", () => {
    const n = nav();
    registerServiceWorker(n, { protocol: "file:" });
    expect(n.serviceWorker.register).not.toHaveBeenCalled();
    expect(() => registerServiceWorker({}, { protocol: "https:" })).not.toThrow();
  });

  it("swallows a failed registration", async () => {
    const failing = { serviceWorker: { register: vi.fn(() => Promise.reject(new Error("blocked"))) } };
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    registerServiceWorker(failing, { protocol: "https:" });
    await new Promise((r) => setTimeout(r, 0));
    process.off("unhandledRejection", unhandled);
    expect(failing.serviceWorker.register).toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
  });
});
