// Several devices, each with the real store, Gist client and sync code, on one fake Gist.
import { describe, expect, it } from "vitest";
import syncModule from "../src/ui/app/sync.js";
import { memoryStore } from "./memory-store.js";

const { gist: gistModule, state, storage } = globalThis.MTT;
const NOW = new Date(2026, 5, 15, 12).getTime();

function github(remote = null) {
  // `answer`, when set, is what GitHub sends back for the Gist in place of `remote`.
  const gh = { remote, writes: 0, beforeWrite: null, answer: null };
  const file = () => gh.answer || ({ files: gh.remote ? { [gistModule.GIST_FILE]: { content: JSON.stringify(gh.remote) } } : {} });
  gh.fetch = async (_, { method = "GET", body } = {}) => {
    if (method === "GET") { const held = file(); return { ok: true, status: 200, json: async () => held, text: async () => "" }; }
    if (gh.beforeWrite) await gh.beforeWrite();
    gh.writes += 1;
    gh.remote = JSON.parse(JSON.parse(body).files[gistModule.GIST_FILE].content);
    return { ok: true, status: 200, json: async () => ({}) };
  };
  return gh;
}

function device(gh, { clock = 0, saved = null } = {}) {
  let t = NOW + clock;
  const store = state.create({ storage: memoryStore(saved ? { [storage.KEY]: JSON.stringify(saved) } : {}), now: () => (t += 1000) });
  const tokens = memoryStore({ [gistModule.TOKEN_KEY]: "t", [gistModule.GIST_ID_KEY]: "g" });
  const gist = gistModule.create({ storage: tokens, fetch: gh.fetch });
  const silent = { addEventListener() {} };
  const sync = syncModule.create({ doc: silent, win: {}, store, gist, router: { getCurrent: () => "quiz" } });
  sync.markReconciled();
  return { store, sync: sync.syncGist, status: gist.getStatus, isUndecided: gist.isUndecided, choice: sync.copyToChoose, reconnect: () => tokens.setItem("mtt.gh.sync", JSON.stringify({ undecided: true })), practise: (id) => store.recordAnswer(id, { correct: true }), skills: () => Object.keys(store.srsMap()).sort() };
}

/** Syncs every device in turn until a whole round writes nothing. */
async function settle(gh, devices) {
  for (let round = 1; round <= 5; round++) {
    const before = gh.writes;
    for (const d of devices) await d.sync();
    if (gh.writes === before) return;
  }
  throw new Error("The devices never settled");
}

describe("devices sharing a Gist", () => {
  it("keep what each practised apart, whatever their clocks say, and settle on one copy", async () => {
    const gh = github();
    const devices = [0, 86400000, -86400000].map((clock) => device(gh, { clock }));
    devices[0].practise("shared");
    await settle(gh, devices);
    devices.forEach((d, i) => d.practise(`own-${i}`));
    await settle(gh, devices);
    devices.forEach((d) => {
      expect(d.skills()).toEqual(["own-0", "own-1", "own-2", "shared"]);
      expect(d.store.get()).toEqual(devices[0].store.get());
    });
  });

  it("recover what one overwrote by sending at the same moment", async () => {
    const gh = github();
    const [a, b] = [device(gh), device(gh)];
    a.practise("shared");
    await settle(gh, [a, b]);
    a.practise("a");
    b.practise("b");
    let waiting = 0, open;
    const both = new Promise((resolve) => { open = resolve; });
    gh.beforeWrite = () => { if (++waiting === 2) open(); return both; };
    await Promise.all([a.sync(), b.sync()]);
    gh.beforeWrite = null;
    await settle(gh, [a, b]);
    [a, b].forEach((d) => expect(d.skills()).toEqual(["a", "b", "shared"]));
  });

  it("keep an answer given while another device's progress is on its way", async () => {
    const gh = github();
    const [a, b] = [device(gh), device(gh)];
    a.practise("a");
    await a.sync();
    b.practise("b");
    const syncing = b.sync();
    b.practise("meanwhile");
    await syncing;
    await settle(gh, [a, b]);
    [a, b].forEach((d) => expect(d.skills()).toEqual(["a", "b", "meanwhile"]));
  });

  it.each([
    ["reset", (d) => d.store.reset(), []],
    ["restored backup", (d) => d.store.restore({ totalAnswered: 1, srs: { backup: {} }, settings: {} }), ["backup"]],
  ])("all take a %s, even one that practised offline and later", async (_, replace, left) => {
    const gh = github();
    const [a, b] = [device(gh), device(gh, { clock: 86400000 })];
    a.practise("shared");
    await settle(gh, [a, b]);
    replace(a);
    b.practise("offline");
    await settle(gh, [b, a]);
    [a, b].forEach((d) => expect(d.skills()).toEqual(left));
  });

  it("include a blank one that has just connected, which takes the Gist's copy whole and sends nothing", async () => {
    const gh = github();
    const a = device(gh);
    ["one", "two"].forEach(a.practise);
    await a.sync();
    const [held, { writes }] = [structuredClone(gh.remote), gh];
    const blank = device(gh);
    blank.reconnect();
    await blank.sync();
    expect(blank.store.get()).toEqual(held);
    expect([gh.writes, gh.remote, blank.isUndecided()]).toEqual([writes, held, false]);
  });

  it("lose nothing when one connects again after its token ran out", async () => {
    const gh = github();
    const [a, c] = [device(gh), device(gh)];
    a.practise("shared");
    await settle(gh, [a, c]);
    c.practise("offline");
    a.practise("a");
    a.reconnect();
    await settle(gh, [a, c]);
    [a, c].forEach((d) => expect(d.skills()).toEqual(["a", "offline", "shared"]));
  });

  it("are asked which copy to keep on connecting after restoring an old backup", async () => {
    const gh = github();
    const [a, b] = [device(gh), device(gh)];
    a.practise("month-1");
    await a.sync();
    const backup = structuredClone(a.store.get());
    a.practise("month-2");
    await a.sync();
    b.store.restore(backup);
    b.reconnect();
    await b.sync();
    expect(b.choice()).toBeTruthy();
    expect(Object.keys(gh.remote.srs).sort()).toEqual(["month-1", "month-2"]);
  });

  it("keep later practice when one was reset long ago with an older version of the app", async () => {
    const DAY = 86400000;
    const old = (savedAt, ids, extra) => ({ stateVersion: 4, savedAt, totalAnswered: ids.length, srs: Object.fromEntries(ids.map((id) => [id, { seen: 1, lastSeen: savedAt }])), settings: {}, ...extra });
    const practised = old(NOW - DAY, ["m1", "m2"]);
    const gh = github(practised);
    const [a, b] = [device(gh, { saved: old(NOW - 90 * DAY, ["one"], { resetAt: NOW - 91 * DAY }) }), device(gh, { saved: practised })];
    a.practise("back");
    await settle(gh, [a, b]);
    [a, b].forEach((d) => expect(d.skills()).toEqual(expect.arrayContaining(["back", "m1", "m2"])));
  });

  it("hold no answer log once one turns it off", async () => {
    const gh = github();
    const [a, b] = [device(gh), device(gh, { clock: 86400000 })];
    a.store.setLogAnswers(true);
    a.practise("shared");
    await settle(gh, [a, b]);
    a.store.setLogAnswers(false);
    b.practise("offline");
    expect(b.store.get().answerLog).toHaveLength(2);
    await settle(gh, [a, b]);
    [a.store.get(), b.store.get(), gh.remote].forEach((s) => { expect(s.settings.logAnswers).toBe(false); expect(s.answerLog).toEqual([]); });
  });

  it("carry over progress saved before copies recorded their changes", async () => {
    const old = (savedAt, ids) => ({ stateVersion: 4, savedAt, totalAnswered: ids.length, srs: Object.fromEntries(ids.map((id) => [id, { seen: 1, lastSeen: savedAt }])), settings: {} });
    const gh = github(old(500, ["first"]));
    const [a, b] = [device(gh, { saved: old(500, ["first"]) }), device(gh, { saved: old(500, ["first"]) })];
    a.practise("a");
    b.practise("b");
    await settle(gh, [a, b]);
    [a, b].forEach((d) => expect(d.skills()).toEqual(["a", "b", "first"]));
    expect(gh.remote.stateVersion).toBe(4);
  });
});

describe("a Gist whose progress can't be read", () => {
  const held = (file) => ({ files: { [gistModule.GIST_FILE]: file } });

  it.each([
    ["another kind of JSON object", held({ content: '{"notes":["mine"]}' }), /isn't progress Motif can read/],
    ["another app's settings", held({ content: '{"settings":{"editor.fontSize":14},"extensions":["x"]}' }), /isn't progress Motif can read/],
    ["notes with a streak", held({ content: '{"streak":5,"notes":["mine"]}' }), /isn't progress Motif can read/],
    ["progress without its cards", held({ content: '{"srs":null,"settings":{}}' }), /isn't progress Motif can read/],
    ["a JSON list", held({ content: "[1]" }), /isn't progress Motif can read/],
    ["a bare JSON value", held({ content: "0" }), /isn't progress Motif can read/],
    ["text that isn't JSON", held({ content: '{"srs":{' }), /isn't progress Motif can read/],
    ["progress from a newer version", held({ content: '{"stateVersion":99,"srs":{}}' }), /newer version/],
    ["progress from an old version", held({ content: '{"stateVersion":3,"savedAt":99999999999999,"totalAnswered":9,"srs":{"g1-notes":{"box":3}}}' }), /old version.*unchanged.*delete the Gist/],
    ["progress from an old version with no practice", held({ content: '{"srs":{},"settings":{}}' }), /old version/],
    ["progress from the first version", held({ content: '{"boxes":{},"lastSeen":{},"settings":{"grade":4}}' }), /isn't progress Motif can read/],
    ["a file sent without its text", held({}), /Could not read/],
    ["a long file that downloads empty", held({ truncated: true, content: "", raw_url: "https://raw" }), /Could not read/],
    ["an answer that isn't a Gist", {}, /Could not read/],
  ])("is left alone, and the learner told, when it is %s", async (_, answer, message) => {
    const gh = github();
    const d = device(gh);
    d.practise("here");
    gh.answer = answer;
    d.reconnect();
    for (let i = 0; i < 2; i++) await expect(d.sync()).rejects.toThrow(message);
    expect(gh.writes).toBe(0);
    expect(d.skills()).toEqual(["here"]);
    expect(d.status().error).toMatch(message);
    expect(d.isUndecided()).toBe(true);

    gh.answer = null;
    await d.sync();
    expect([gh.writes, d.status().error]).toEqual([1, null]);
  });

  it("is left alone by a blank device when it is from an old version", async () => {
    const gh = github({ stateVersion: 3, srs: { "g1-notes": { box: 3 } }, totalAnswered: 9 });
    const d = device(gh);
    await expect(d.sync()).rejects.toThrow(/old version/);
    expect([gh.writes, gh.remote.stateVersion, d.skills()]).toEqual([0, 3, []]);
  });

  it("is synced with when it holds a copy just reset", async () => {
    const gh = github();
    const [a, b] = [device(gh), device(gh)];
    a.practise("before");
    await settle(gh, [a, b]);
    a.store.reset();
    await settle(gh, [a, b]);
    b.practise("after");
    await settle(gh, [a, b]);
    [a, b].forEach((d) => expect(d.skills()).toEqual(["after"]));
  });

  it.each([["has no progress file", { files: {} }], ["holds an empty one", held({ content: "" })], ["holds an empty object", held({ content: "{}" })],
    ["holds a copy with no practice", held({ content: JSON.stringify(storage.defaultState()) })]])("is filled when it %s", async (_, answer) => {
    const gh = github();
    gh.answer = answer;
    const d = device(gh);
    d.practise("here");
    await d.sync();
    expect(Object.keys(gh.remote.srs)).toEqual(["here"]);
  });
});
