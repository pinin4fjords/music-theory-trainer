// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { answerCurrent, buttonByText, NOW, openPage } from "./app-harness.js";
import { progressStore } from "./memory-store.js";

const { storage, quizResume, gist: gistModule } = globalThis.MTT;

function fakePersist(best) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  return {
    release: () => release(),
    init: async () => ({}),
    readCopies: async () => { await gate; return best ? [best] : []; },
    mirror: async () => ({ file: "unlinked" }),
  };
}

function fakeGist(remote) {
  let held = remote;
  let synced = remote ? remote.savedAt : null;
  return {
    pushes: [],
    isConnected: () => true,
    getStatus: () => ({ connected: true, lastSuccess: null, error: null, authError: false }),
    pull: vi.fn(async () => { synced = held ? held.savedAt : null; return held; }),
    push: vi.fn(async function (s) { this.pushes.push(s); held = JSON.parse(JSON.stringify(s)); synced = s.savedAt; }),
    needsPush: (s) => s.savedAt !== synced,
    isUndecided: () => false,
    settle: () => {},
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const RETURNING = { stateVersion: 4, savedAt: 100, versions: { saved: 100 }, totalAnswered: 3, srs: {}, settings: { grade: 4, gradeChosen: true } };

function boot(over) {
  return openPage({ seed: "safety", persist: fakePersist(), gist: null, ...over });
}

beforeEach(() => {
  window.location.hash = "";
  localStorage.removeItem(quizResume.KEY);
});

afterEach(() => { vi.useRealTimers(); });

describe("data safety - Gist sync", () => {
  it("a stale tab adopts newer progress instead of pushing its old copy", async () => {
    const gist = fakeGist({ stateVersion: 4, savedAt: 500, versions: { saved: 500 }, totalAnswered: 43, srs: {}, settings: { grade: 4 } });
    const persist = fakePersist();
    const inst = boot({ storage: progressStore(RETURNING), persist, gist });
    persist.release();
    await flush(); await flush();

    document.dispatchEvent(new Event("visibilitychange"));
    await flush(); await flush();

    expect(inst.store.get().totalAnswered).toBe(43);
    expect(gist.pushes).toHaveLength(0);
  });

  it("a fresh browser never pushes before reconciling, then adopts the backup", async () => {
    const gist = fakeGist({ stateVersion: 4, savedAt: 50, versions: { saved: 50 }, totalAnswered: 50, srs: {}, settings: { grade: 6, gradeChosen: true } });
    const persist = fakePersist();
    const inst = boot({ storage: progressStore(), persist, gist });

    inst.store.setSetting("grade", 2);
    inst.store.setSetting("gradeChosen", true);
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(gist.pull).not.toHaveBeenCalled();

    persist.release();
    await flush(); await flush(); await flush();
    expect(inst.store.get().totalAnswered).toBe(50);
    expect(gist.pushes).toHaveLength(0);
  });

  it("pushes local progress the Gist doesn't hold, carrying its own savedAt", async () => {
    const gist = fakeGist({ stateVersion: 4, savedAt: 50, versions: { saved: 50 }, totalAnswered: 1, srs: {}, settings: {} });
    const persist = fakePersist();
    boot({ storage: progressStore(RETURNING), persist, gist });
    persist.release();
    await flush(); await flush(); await flush();

    expect(gist.pushes).toHaveLength(1);
    expect(gist.pushes[0].savedAt).toBe(100);
  });

  it("a background adopt updates the header without restarting a live quiz", async () => {
    const persist = fakePersist({ stateVersion: 4, savedAt: NOW + 1000, versions: { saved: NOW + 1000 }, totalAnswered: 60, streak: 4, lastDay: globalThis.MTT.srs.dayKey(NOW), srs: {}, settings: { grade: 4, gradeChosen: true } });
    const inst = boot({ storage: progressStore(RETURNING), persist });
    inst.router.navigate("quiz");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);

    persist.release();
    await flush(); await flush();

    expect(inst.store.get().totalAnswered).toBe(60);
    expect(document.querySelector("#streak").textContent.trim()).toBe("4");
    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);
  });
});

describe("data safety - other tabs and devices", () => {
  it("shows where progress is saved after taking in another copy", async () => {
    const persist = Object.assign(fakePersist(Object.assign({}, RETURNING, { savedAt: 200, versions: { saved: 200 } })), { init: async () => ({ fileSupported: true, fileLinked: true, fileName: "p.json" }) });
    const inst = boot({ storage: progressStore(RETURNING), persist });
    persist.release();
    await flush();
    expect(inst.store.get().savedAt).toBe(200);
    expect(document.querySelector("#home-data-title").textContent).toBe("File auto-save is on");
  });

  it("recovers the other saved copy without waiting for the browser's storage prompt", async () => {
    const persist = Object.assign(fakePersist(Object.assign({}, RETURNING, { totalAnswered: 60 })), { init: () => new Promise(() => {}) });
    const inst = boot({ storage: progressStore(), persist });
    persist.release();
    await flush();
    expect(inst.store.get().totalAnswered).toBe(60);
  });

  it("adopts progress another tab wrote, so its next save can't overwrite it", () => {
    const inst = boot({ storage: progressStore(RETURNING) });
    const newer = Object.assign({}, RETURNING, { savedAt: 200, versions: { saved: 200 }, totalAnswered: 23 });
    window.dispatchEvent(new StorageEvent("storage", { key: storage.KEY, newValue: JSON.stringify(newer) }));
    expect(inst.store.get().totalAnswered).toBe(23);

    inst.store.setSetting("sound", false);
    expect(inst.store.get().totalAnswered).toBe(23);
  });
});

describe("data safety - choosing which progress to keep", () => {
  const REMOTE = { stateVersion: 4, savedAt: 50, versions: { saved: 50 }, totalAnswered: 40, srs: {}, settings: { grade: 6, gradeChosen: true } };
  const settle = async () => { for (let i = 0; i < 12; i++) await flush(); };

  // The real sync client against an in-memory GitHub that answers only while
  // `online` and, once `hold()` is called, only after `release()`.
  function github(remote = REMOTE) {
    const gh = { remote, writes: 0, online: true };
    let gate = Promise.resolve();
    gh.hold = () => { gate = new Promise((resolve) => { gh.release = resolve; }); };
    gh.fetch = async (url, init = {}) => {
      await gate;
      if (!gh.online) throw new Error("offline");
      const reply = (body) => ({ ok: true, status: 200, json: async () => body });
      const path = new URL(url).pathname;
      if (path === "/user") return reply({ login: "learner" });
      if (init.method) {
        gh.writes++;
        gh.remote = JSON.parse(JSON.parse(init.body).files[gistModule.GIST_FILE].content);
        return reply({ id: "g" });
      }
      if (path === "/gists") return reply(gh.remote ? [{ id: "g", description: gistModule.GIST_DESC }] : []);
      return reply({ files: { [gistModule.GIST_FILE]: { content: JSON.stringify(gh.remote) } } });
    };
    return gh;
  }

  const question = () => document.querySelector(".copy-choice");
  const choose = (which) => [...question().querySelectorAll("button")][which === "other" ? 0 : 1].click();
  const homeStatus = () => document.querySelector("#home-data-title").textContent;

  async function start(gh, { local = RETURNING, saved = progressStore(local), tokens = progressStore(), persist = fakePersist() } = {}) {
    const inst = boot({ storage: saved, persist, gist: gistModule.create({ storage: tokens, fetch: gh.fetch }) });
    persist.release();
    await settle();
    return Object.assign(inst, { saved, tokens, reload: () => start(gh, { saved, tokens }) });
  }

  function connect(inst) {
    inst.router.navigate("data");
    const input = document.querySelector("#pat-input");
    input.value = "ghp_0123456789";
    input.dispatchEvent(new Event("input"));
    document.querySelector("#pat-connect").click();
  }

  it.each([["GitHub's", "other", 40, 50], ["this device's", "ours", 3, NOW + 120000]])("asks on connecting, and keeps %s copy in both places", async (_, which, total, savedAt) => {
    // The copy turned down is the newer, here by a clock running ahead.
    const gh = github(Object.assign({}, REMOTE, { savedAt }));
    const inst = await start(gh);
    connect(inst);
    await settle();

    expect(question().textContent).toMatch(/GitHub: 40 questions answered/);
    expect(question().contains(document.activeElement)).toBe(true);
    expect([gh.writes, inst.store.get().totalAnswered]).toEqual([0, 3]);
    choose(which);
    await settle();
    expect(question()).toBeNull();
    expect(inst.store.get().totalAnswered).toBe(total);
    expect(gh.remote.totalAnswered).toBe(total);
    expect(document.querySelector("#data-status-title").textContent).toBe("GitHub sync is on");
    expect(document.querySelector("#pat-input")).toBeNull();
  });

  it("waits when the page is left, changing neither copy until Your data is next open", async () => {
    const gh = github();
    const inst = await start(gh);
    gh.hold();
    connect(inst);
    inst.router.navigate("quiz");
    gh.release();
    await settle();
    answerCurrent();
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();

    expect(question()).toBeNull();
    expect(gh.writes).toBe(0);
    expect(inst.store.get().totalAnswered).toBe(4);

    inst.router.navigate("home");
    expect(homeStatus()).toBe("GitHub sync is waiting for you");

    inst.router.navigate("data");
    await settle();
    expect(question().textContent).toMatch(/This device: 4 questions answered/);
    choose("other");
    await settle();
    expect(inst.store.get().totalAnswered).toBe(40);
  });

  it("still waits after a reload", async () => {
    const gh = github();
    const first = await start(gh);
    gh.hold();
    connect(first);
    first.router.navigate("home");
    gh.release();
    await settle();

    const inst = await first.reload();
    expect(gh.writes).toBe(0);
    expect(inst.store.get().totalAnswered).toBe(3);
    expect(homeStatus()).toBe("GitHub sync is waiting for you");
    inst.router.navigate("data");
    expect(question()).toBeTruthy();
  });

  it("doesn't let a later sync decide when GitHub's copy couldn't be read on connecting", async () => {
    const gh = github();
    const inst = await start(gh);
    connect(inst);
    inst.router.navigate("home");
    await vi.waitFor(() => expect(inst.ctx.gist.isConnected()).toBe(true));
    gh.online = false;
    await settle();
    gh.online = true;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(homeStatus()).toBe("GitHub sync is waiting for you");
    expect(gh.writes).toBe(0);
  });

  it("asks again, changing nothing, if either copy has changed since it was shown", async () => {
    const gh = github();
    const inst = await start(gh);
    connect(inst);
    await settle();
    gh.remote = Object.assign({}, REMOTE, { savedAt: 60, versions: { saved: 60 }, totalAnswered: 45 });
    choose("ours");
    await settle();
    expect(gh.writes).toBe(0);
    expect(question().textContent).toMatch(/GitHub: 45 questions answered/);

    const other = Object.assign({}, RETURNING, { savedAt: 200, versions: { saved: 200 }, totalAnswered: 7 });
    window.dispatchEvent(new StorageEvent("storage", { key: storage.KEY, newValue: JSON.stringify(other) }));
    expect(question().textContent).toMatch(/This device: 7 questions answered/);
    choose("ours");
    await settle();
    expect(gh.remote.totalAnswered).toBe(7);
  });

  it("changes nothing when GitHub can't be reached to carry out the answer", async () => {
    const gh = github();
    const inst = await start(gh);
    connect(inst);
    await settle();
    gh.online = false;
    choose("other");
    await settle();
    expect(inst.store.get().totalAnswered).toBe(3);
    expect([...question().querySelectorAll("button")].every((b) => !b.disabled)).toBe(true);
  });

  it("drops GitHub's copy if the learner disconnects while it is being read", async () => {
    const gh = github(Object.assign({}, REMOTE, { savedAt: 500, versions: { saved: 500 } }));
    const inst = await start(gh);
    connect(inst);
    await settle();
    gh.hold();
    document.dispatchEvent(new Event("visibilitychange"));
    inst.router.navigate("home");
    inst.router.navigate("data");
    buttonByText(/^Disconnect this device$/).click();
    gh.release();
    await settle();
    expect(inst.store.get().totalAnswered).toBe(3);
    expect(inst.tokens.getItem("mtt.gh.sync")).toBeNull();
    expect(document.querySelector("#pat-input")).toBeTruthy();
  });

  it("needs no answer when only one side holds progress", async () => {
    const gh = github();
    const inst = await start(gh, { local: { stateVersion: 4, srs: {}, settings: { grade: 4, gradeChosen: true } } });
    gh.hold();
    connect(inst);
    inst.router.navigate("home");
    gh.release();
    await settle();
    expect(homeStatus()).toBe("GitHub sync is on");
    expect(inst.store.get().totalAnswered).toBe(40);
  });

  it("shows the connection on a Your data page opened again meanwhile", async () => {
    const gh = github(null);
    const inst = await start(gh);
    gh.hold();
    connect(inst);
    inst.router.navigate("home");
    inst.router.navigate("data");
    gh.release();
    await settle();
    expect(document.querySelector("#pat-input")).toBeNull();
    expect(gh.remote.totalAnswered).toBe(3);
  });

  it("leaves a save file and this device alone when the page is left while the file is read", async () => {
    let picked;
    const keep = vi.fn(async () => ({ file: "ok" }));
    const persist = Object.assign(fakePersist(), {
      init: async () => ({ fileSupported: true, fileOpenSupported: true }),
      linkFile: () => new Promise((resolve) => { picked = () => resolve({ name: "p.json", existing: REMOTE, keep }); }),
    });
    const inst = await start(github(), { persist });
    inst.router.navigate("data");
    const open = () => buttonByText(/^Use another device's save file$/).click();
    open();
    inst.router.navigate("quiz");
    picked();
    await settle();
    expect(question()).toBeNull();
    expect(inst.store.get().totalAnswered).toBe(3);

    inst.router.navigate("data");
    open();
    picked();
    await settle();
    expect(question()).toBeTruthy();
    expect(keep).not.toHaveBeenCalled();
    choose("other");
    await settle();
    expect(keep).toHaveBeenCalledOnce();
    expect(keep.mock.lastCall[0].totalAnswered).toBe(40);
    expect(inst.store.get().totalAnswered).toBe(40);
  });

  it("keeps this device's copy over a save file from a device whose clock is ahead", async () => {
    const existing = Object.assign({}, REMOTE, { savedAt: Date.now() + 86400000, versions: { saved: Date.now() + 86400000 } });
    const keep = vi.fn(async () => ({ file: "ok" }));
    const persist = Object.assign(fakePersist(), {
      init: async () => ({ fileSupported: true, fileOpenSupported: true }),
      linkFile: async () => ({ name: "p.json", existing, keep }),
    });
    const inst = await start(github(), { persist });
    inst.router.navigate("data");
    buttonByText(/^Use another device's save file$/).click();
    await settle();
    choose("this");
    await settle();
    expect(keep.mock.lastCall[0].totalAnswered).toBe(3);
    expect(inst.store.hydrate(existing)).toBe(false);
  });

  it("takes newer progress from a save file when it is reconnected", async () => {
    const persist = Object.assign(fakePersist(), {
      init: async () => ({ fileSupported: true, fileLinked: true, needsPermission: true }),
      reconnectFile: async () => ({ linked: true, state: Object.assign({}, REMOTE, { savedAt: 500, versions: { saved: 500 } }) }),
    });
    const inst = await start(github(), { persist });
    inst.router.navigate("data");
    buttonByText(/^Reconnect save file$/).click();
    await settle();
    expect(inst.store.get().totalAnswered).toBe(40);
  });

  it("writes this device's progress to a reconnected save file that holds an older copy", async () => {
    const mirror = vi.fn(async () => ({ file: "ok" }));
    const persist = Object.assign(fakePersist(), {
      init: async () => ({ fileSupported: true, fileLinked: true, needsPermission: true }),
      reconnectFile: async () => ({ linked: true, state: Object.assign({}, REMOTE, { savedAt: 1, versions: { saved: 1 } }) }),
      mirror,
    });
    const inst = await start(github(), { persist });
    inst.router.navigate("data");
    buttonByText(/^Reconnect save file$/).click();
    await settle();
    expect(mirror.mock.lastCall[0].totalAnswered).toBe(3);
  });

  it("says when a reconnected save file can't be saved to, until another is chosen", async () => {
    let status = { fileSupported: true, fileLinked: true, needsPermission: true };
    const persist = Object.assign(fakePersist(), {
      init: async () => status,
      reconnectFile: async () => { status = { fileSupported: true, fileLinked: true }; return { linked: true, state: null }; },
      unlinkFile: async () => { status = { fileSupported: true }; },
      linkFile: async () => { status = { fileSupported: true, fileLinked: true }; return { name: "p.json", file: "ok" }; },
      mirror: async () => ({ file: "unreadable" }),
    });
    const inst = await start(github(), { persist });
    inst.router.navigate("data");
    const banner = document.querySelector(".save-warning");
    const live = () => ["a11y-live", "a11y-live-assertive"].map((id) => (document.getElementById(id) || {}).textContent).join();
    buttonByText(/^Reconnect save file$/).click();
    await settle();
    expect(live()).not.toMatch(/reconnected/);
    expect(banner.textContent).toMatch(/isn't progress Motif can read/);
    buttonByText(/^Stop auto-saving$/).click();
    await settle();
    expect(banner.hidden).toBe(true);
    buttonByText(/^Create a save file$/).click();
    await settle();
    expect(banner.hidden).toBe(true);
  });

  it("doesn't say the Gist is syncing while sync is failing", async () => {
    const gh = github();
    const inst = await start(gh);
    connect(inst);
    await settle();
    choose("other");
    await settle();
    const line = () => document.querySelector("#github-sync-area .ok-line");
    expect(line().hidden).toBe(false);
    gh.online = false;
    buttonByText(/^Sync now$/).click();
    await settle();
    expect(line().hidden).toBe(true);
    gh.online = true;
    buttonByText(/^Sync now$/).click();
    await settle();
    expect(line().hidden).toBe(false);
  });

  it("offers no save file while the stored progress is from a newer version", async () => {
    const persist = Object.assign(fakePersist(), { init: async () => ({ fileSupported: true, fileOpenSupported: true }) });
    const inst = await start(github(), { persist, local: Object.assign({}, RETURNING, { stateVersion: 99 }) });
    inst.router.navigate("data");
    expect(document.querySelector("#file-link-area").textContent).toContain(storage.NEWER_VERSION_MESSAGE);
    expect(document.querySelector("#file-link-area button")).toBeNull();
  });

  it("keeps a reset made while the other saved copies are being read", async () => {
    const persist = fakePersist(Object.assign({}, REMOTE, { savedAt: Date.now() + 86400000, versions: { saved: Date.now() + 86400000 } }));
    const inst = boot({ storage: progressStore(RETURNING), persist, gist: null });
    inst.store.reset();
    persist.release();
    await settle();
    expect(inst.store.get().totalAnswered).toBe(0);
  });

  it("leaves an open dialog and focus alone when progress arrives in the background", async () => {
    const inst = await start(github());
    inst.ctx.C.openExplainerModal();
    const focused = document.activeElement;
    window.dispatchEvent(new StorageEvent("storage", { key: storage.KEY, newValue: JSON.stringify(Object.assign({}, RETURNING, { savedAt: 200, versions: { saved: 200 }, totalAnswered: 7 })) }));
    expect(focused.isConnected && document.activeElement === focused).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    inst.router.navigate("progress");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each([["a backup", JSON.stringify(REMOTE)], ["a file that isn't one", "nonsense"]])("drops a restore from %s when the page is left while it is read", async (_, text) => {
    const alerted = vi.spyOn(window, "alert").mockImplementation(() => {});
    const readers = [];
    vi.stubGlobal("FileReader", class { readAsText() { this.result = text; readers.push(this); } });
    const inst = await start(github());
    inst.router.navigate("data");
    const input = document.querySelector("#restore-file");
    Object.defineProperty(input, "files", { value: [new Blob([text])] });
    input.dispatchEvent(new Event("change"));
    inst.router.navigate("quiz");
    readers[0].onload();
    readers[0].onerror();
    vi.unstubAllGlobals();

    expect(alerted).not.toHaveBeenCalled();
    expect(inst.router.getCurrent()).toBe("quiz");
    expect(inst.store.get().totalAnswered).toBe(3);
    alerted.mockRestore();
  });
});

describe("data safety - untrusted progress and failed saves", () => {
  it("renders a malicious saved copy as inert text", () => {
    const evil = "<img src=x id=pwned onerror=alert(1)>";
    boot({ storage: progressStore(Object.assign({}, RETURNING, { streak: evil, totalAnswered: evil, misses: [{ grade: evil, prompt: evil }] })) });
    expect(document.querySelector("#pwned")).toBeNull();
    expect(document.querySelector("#streak").textContent.trim()).toBe("0");
  });

  it("shows a warning when a save fails", () => {
    const shared = progressStore(RETURNING);
    const inst = boot({ storage: shared });
    shared.setItem = () => { throw new Error("QuotaExceededError"); };
    inst.store.setSetting("sound", false);
    const banner = document.querySelector(".save-warning");
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toMatch(/couldn't be saved/);
  });
});

describe("data safety - quiz resume", () => {
  it("a reload after answering resumes at the next question without re-recording", () => {
    const shared = progressStore(RETURNING);
    const inst = boot({ storage: shared });
    inst.router.navigate("quiz");
    answerCurrent();
    const answered = inst.store.get().totalAnswered;

    const reloaded = boot({ storage: shared });
    [...document.querySelectorAll("#main button")].find((b) => b.textContent === "Resume").click();

    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);
    expect(reloaded.store.get().totalAnswered).toBe(answered);
  });

  it("drops a snapshot older than a day", () => {
    const store = progressStore();
    quizResume.save({ savedAt: NOW, idx: 1 }, store);
    expect(quizResume.load(store, NOW + 1000)).toBeTruthy();
    expect(quizResume.load(store, NOW + quizResume.MAX_AGE_MS + 1)).toBeNull();
    expect(quizResume.load(store, NOW)).toBeNull();
  });
});
