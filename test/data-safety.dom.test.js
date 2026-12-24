// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { answerCurrent } from "./app-harness.js";

const { app, storage, quizResume, gist: gistModule } = globalThis.MTT;

const NOW = 1700000000000;

function scaffold() {
  document.body.innerHTML = `
    <header class="appbar">
      <nav class="tabs"><button type="button" data-tab="home" class="active">Home</button></nav>
      <select id="grade-select"></select>
      <span id="level">·</span>
      <span id="streak">🔥 0</span>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

function fakeStore(seedState) {
  const m = new Map();
  if (seedState) m.set(storage.KEY, JSON.stringify(seedState));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function fakePersist(best) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  return {
    release: () => release(),
    init: async () => ({}),
    readBest: async () => { await gate; return best || null; },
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

const RETURNING = { stateVersion: 3, savedAt: 100, totalAnswered: 3, srs: {}, settings: { grade: 4, gradeChosen: true } };

function boot(over) {
  scaffold();
  return app.boot(Object.assign({ document, now: () => NOW, seed: "safety", persist: fakePersist(), gist: null }, over));
}

beforeEach(() => {
  window.location.hash = "";
  localStorage.removeItem(quizResume.KEY);
});

afterEach(() => { vi.useRealTimers(); });

describe("data safety - Gist sync", () => {
  it("a stale tab adopts newer progress instead of pushing its old copy", async () => {
    const gist = fakeGist({ savedAt: 500, totalAnswered: 43, srs: {}, settings: { grade: 4 } });
    const persist = fakePersist();
    const inst = boot({ storage: fakeStore(RETURNING), persist, gist });
    persist.release();
    await flush(); await flush();

    document.dispatchEvent(new Event("visibilitychange"));
    await flush(); await flush();

    expect(inst.store.get().totalAnswered).toBe(43);
    expect(gist.pushes).toHaveLength(0);
  });

  it("a fresh browser never pushes before reconciling, then adopts the backup", async () => {
    const gist = fakeGist({ savedAt: 50, totalAnswered: 50, srs: {}, settings: { grade: 6, gradeChosen: true } });
    const persist = fakePersist();
    const inst = boot({ storage: fakeStore(), persist, gist });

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
    const gist = fakeGist({ savedAt: 50, totalAnswered: 1, srs: {}, settings: {} });
    const persist = fakePersist();
    boot({ storage: fakeStore(RETURNING), persist, gist });
    persist.release();
    await flush(); await flush(); await flush();

    expect(gist.pushes).toHaveLength(1);
    expect(gist.pushes[0].savedAt).toBe(100);
  });

  it("a background adopt updates the header without restarting a live quiz", async () => {
    const persist = fakePersist({ savedAt: NOW + 1000, totalAnswered: 60, streak: 4, srs: {}, settings: { grade: 4, gradeChosen: true } });
    const inst = boot({ storage: fakeStore(RETURNING), persist });
    inst.router.navigate("quiz");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);

    persist.release();
    await flush(); await flush();

    expect(inst.store.get().totalAnswered).toBe(60);
    expect(document.querySelector("#streak").textContent).toBe("🔥 4");
    expect(document.querySelector(".progress-count").textContent).toMatch(/^2 \//);
  });
});

describe("data safety - other tabs and devices", () => {
  it("adopts progress another tab wrote, so its next save can't overwrite it", () => {
    const inst = boot({ storage: fakeStore(RETURNING) });
    const newer = Object.assign({}, RETURNING, { savedAt: 200, totalAnswered: 23 });
    window.dispatchEvent(new StorageEvent("storage", { key: storage.KEY, newValue: JSON.stringify(newer) }));
    expect(inst.store.get().totalAnswered).toBe(23);

    inst.store.setSetting("sound", false);
    expect(inst.store.get().totalAnswered).toBe(23);
  });
});

describe("data safety - choosing which progress to keep", () => {
  const REMOTE = { stateVersion: 3, savedAt: 50, totalAnswered: 40, srs: {}, settings: { grade: 6, gradeChosen: true } };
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

  let asked;
  beforeEach(() => { asked = vi.spyOn(window, "confirm").mockReturnValue(true); });
  afterEach(() => { asked.mockRestore(); });

  async function start(gh, { local = RETURNING, saved = fakeStore(local), tokens = fakeStore(), persist = fakePersist() } = {}) {
    const inst = boot({ storage: saved, persist, gist: gistModule.create({ storage: tokens, fetch: gh.fetch }) });
    persist.release();
    await settle();
    return Object.assign(inst, { reload: () => start(gh, { saved, tokens }) });
  }

  function connect(inst) {
    inst.router.navigate("data");
    const input = document.querySelector("#pat-input");
    input.value = "ghp_0123456789";
    input.dispatchEvent(new Event("input"));
    document.querySelector("#pat-connect").click();
  }

  it.each([["GitHub's", true, 40], ["this device's", false, 3]])("asks once on connecting, and keeps %s copy in both places", async (_, answer, total) => {
    asked.mockReturnValue(answer);
    // Newer than this device's, so that only the choice can keep the other.
    const gh = github(Object.assign({}, REMOTE, { savedAt: 500 }));
    const inst = await start(gh);
    connect(inst);
    await settle();

    expect(asked).toHaveBeenCalledOnce();
    expect(asked.mock.calls[0][0]).toMatch(/40 questions answered/);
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

    expect(asked).not.toHaveBeenCalled();
    expect(gh.writes).toBe(0);
    expect(inst.store.get().totalAnswered).toBe(4);
    expect(document.querySelector(".quiz-card, .progress-count")).toBeTruthy();

    inst.router.navigate("home");
    expect(document.querySelector("#home-data-title").textContent).toBe("GitHub sync is waiting for you");

    inst.router.navigate("data");
    await settle();
    expect(asked).toHaveBeenCalledOnce();
    expect(asked.mock.calls[0][0]).toMatch(/This device has 4 questions answered/);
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
    expect(asked).not.toHaveBeenCalled();
    expect(gh.writes).toBe(0);
    expect(inst.store.get().totalAnswered).toBe(3);
    expect(document.querySelector("#home-data-title").textContent).toBe("GitHub sync is waiting for you");
    inst.router.navigate("data");
    await settle();
    expect(asked).toHaveBeenCalledOnce();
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
    expect(asked).not.toHaveBeenCalled();
    expect(gh.writes).toBe(0);
  });

  it("needs no answer when only one side holds progress", async () => {
    const gh = github();
    const inst = await start(gh, { local: { stateVersion: 3, srs: {}, settings: { grade: 4, gradeChosen: true } } });
    gh.hold();
    connect(inst);
    inst.router.navigate("home");
    gh.release();
    await settle();
    expect(asked).not.toHaveBeenCalled();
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
    const keep = vi.fn(async () => {});
    const mirror = vi.fn(async () => ({ file: "unlinked" }));
    const persist = Object.assign(fakePersist(), {
      init: async () => ({ fileSupported: true, fileOpenSupported: true }),
      linkFile: () => new Promise((resolve) => { picked = () => resolve({ name: "p.json", existing: REMOTE, keep }); }),
      mirror,
    });
    const inst = await start(github(), { persist });
    inst.router.navigate("data");
    const open = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Use an existing save file").click();
    open();
    inst.router.navigate("quiz");
    picked();
    await settle();
    expect(asked).not.toHaveBeenCalled();
    expect(keep).not.toHaveBeenCalled();
    expect(inst.store.get().totalAnswered).toBe(3);

    inst.router.navigate("data");
    open();
    picked();
    await settle();
    expect(asked).toHaveBeenCalledOnce();
    expect(keep).toHaveBeenCalledOnce();
    expect(inst.store.get().totalAnswered).toBe(40);
    expect(mirror.mock.lastCall[0].totalAnswered).toBe(40);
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
    boot({ storage: fakeStore(Object.assign({}, RETURNING, { streak: evil, totalAnswered: evil, misses: [{ grade: evil, prompt: evil }] })) });
    expect(document.querySelector("#pwned")).toBeNull();
    expect(document.querySelector("#streak").textContent).toBe("🔥 0");
  });

  it("shows a warning when a save fails", () => {
    const shared = fakeStore(RETURNING);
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
    const shared = fakeStore(RETURNING);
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
    const store = fakeStore();
    quizResume.save({ savedAt: NOW, idx: 1 }, store);
    expect(quizResume.load(store, NOW + 1000)).toBeTruthy();
    expect(quizResume.load(store, NOW + quizResume.MAX_AGE_MS + 1)).toBeNull();
    expect(quizResume.load(store, NOW)).toBeNull();
  });
});
