import { describe, it, expect, vi, afterEach } from "vitest";

const { persist } = globalThis.MTT;

function fakeIdb() {
  const m = new Map();
  return {
    _m: m,
    available: () => true,
    get: (k) => Promise.resolve(m.has(k) ? m.get(k) : null),
    set: (k, v) => { m.set(k, v); return Promise.resolve(true); },
    del: (k) => { m.delete(k); return Promise.resolve(true); },
  };
}

// `onDisk` is what the file holds before it is linked.
function fakeFile(onDisk) {
  let content = onDisk == null ? null : JSON.stringify(onDisk), linked = false, perm = "granted", name = null;
  return {
    supported: () => true,
    setPerm: (p) => { perm = p; },
    getHandle: () => Promise.resolve(linked ? { name } : null),
    link: async () => ({ name: "progress.json", content: content ? JSON.parse(content) : null, keep: async () => { linked = true; name = "progress.json"; } }),
    onDisk: () => (content ? JSON.parse(content) : null),
    preload: (text) => { linked = true; name = "progress.json"; content = text; },
    unlink: async () => { linked = false; content = null; name = null; },
    read: async (request) => {
      if (!linked) return { state: null, linked: false };
      if (perm !== "granted" && !request) return { state: null, linked: true, name, needsPermission: true };
      if (request) perm = "granted";
      return { state: content ? JSON.parse(content) : null, linked: true, name };
    },
    write: async (text) => {
      if (!linked) return "unlinked";
      if (perm !== "granted") return "needsPermission";
      content = text;
      return "ok";
    },
  };
}

// A file handle, as the browser's pickers give, for `disk.text`.
function diskHandle(disk) {
  return {
    name: "progress.json",
    getFile: async () => { if (disk.isLocked) throw new DOMException("", "NotReadableError"); return { text: async () => disk.text }; },
    createWritable: async () => ({ write: async (text) => { disk.text = text; }, close: async () => {} }),
  };
}

function make(over) {
  return persist.create(Object.assign({ persistFn: async () => true }, over));
}

// A stored copy with history, as reconciliation only adopts real progress.
const saved = (savedAt, extra) => Object.assign({ stateVersion: 4, savedAt, versions: { saved: savedAt }, totalAnswered: 3, srs: {}, settings: {} }, extra);

afterEach(() => vi.unstubAllGlobals());

describe("persist - reading the other copies", () => {
  it("gives the usable copies in IndexedDB and the linked file", async () => {
    const idb = fakeIdb();
    const file = fakeFile();
    await idb.set("progress", saved(9, { who: "idb" }));
    file.preload(JSON.stringify(saved(20, { who: "file" })));
    expect((await make({ idb, file }).readCopies()).map((copy) => copy.who)).toEqual(["idb", "file"]);
  });

  it("gives what IndexedDB held as the app opened, even if a blank copy is saved first", async () => {
    const idb = fakeIdb();
    await idb.set("progress", saved(9));
    const p = make({ idb, file: fakeFile() });
    await p.mirror({ savedAt: 10, srs: {}, settings: {} });
    expect((await p.readCopies()).map((copy) => copy.savedAt)).toEqual([9]);
  });

  it("puts a copy in IndexedDB that is too old to use aside before saving over it", async () => {
    const idb = fakeIdb();
    await idb.set("progress", saved(9, { stateVersion: 3 }));
    const p = make({ idb, file: fakeFile() });
    await p.mirror(saved(10));
    expect(await p.readCopies()).toEqual([]);
    expect((await idb.get("progress")).savedAt).toBe(10);
    expect((await idb.get("progress.old")).savedAt).toBe(9);
  });

  it("leaves a copy that is too old to use where it is if it can't be put aside", async () => {
    const idb = fakeIdb();
    await idb.set("progress", saved(9, { stateVersion: 3 }));
    const { set } = idb;
    idb.set = async (key, value) => key === "progress" && set(key, value);
    await make({ idb, file: fakeFile() }).mirror(saved(10));
    expect((await idb.get("progress")).savedAt).toBe(9);
  });

  it("leaves out a stored copy that isn't progress, or is from a newer version", async () => {
    const idb = fakeIdb();
    const file = fakeFile();
    await idb.set("progress", { savedAt: 1e15 });
    file.preload(JSON.stringify(saved(20, { stateVersion: 99 })));
    expect(await make({ idb, file }).readCopies()).toEqual([]);
  });
});

describe("persist - a linked file another device also saves to", () => {
  const copy = (versions, extra) => saved(1, { versions, ...extra });

  it.each([
    ["holds changes this device lacks", { a: 1, b: 1 }],
    ["and this device each hold changes the other lacks", { b: 1 }],
  ])("is not overwritten when it %s", async (_, versions) => {
    const file = fakeFile();
    const onFound = vi.fn();
    file.preload(JSON.stringify(copy(versions, { who: "file" })));
    await make({ idb: fakeIdb(), file, onFound }).mirror(copy({ a: 1 }));
    expect(file.onDisk().who).toBe("file");
    expect(onFound).toHaveBeenCalledWith(expect.objectContaining({ who: "file" }));
  });

  it("is not overwritten when a newer version of the app wrote it", async () => {
    const file = fakeFile();
    file.preload(JSON.stringify(saved(1, { stateVersion: 99 })));
    expect(await make({ idb: fakeIdb(), file }).mirror(saved(50))).toEqual({ file: "newerVersion" });
    expect(file.onDisk().stateVersion).toBe(99);
  });

  it("is not overwritten, linked or read when an old version of the app wrote it", async () => {
    const old = saved(90, { stateVersion: 3 });
    const file = fakeFile();
    file.preload(JSON.stringify(old));
    const onFound = vi.fn();
    const p = make({ idb: fakeIdb(), file, onFound });
    expect(await p.readCopies()).toEqual([]);
    expect(await p.mirror(saved(50))).toEqual({ file: "unreadable" });
    expect(onFound).not.toHaveBeenCalled();
    expect(file.onDisk()).toEqual(old);
    const chosen = fakeFile(old);
    await expect(make({ idb: fakeIdb(), file: chosen }).linkFile(saved(50), { existing: true })).rejects.toThrow(/old version/);
    expect(chosen.onDisk()).toEqual(old);
    expect((await chosen.read(false)).linked).toBe(false);
  });

  it.each([["another kind of JSON", '{"notes":["mine"]}'], ["another app's settings", '{"settings":{"editor.fontSize":14},"extensions":["x"]}'], ["text that isn't JSON", '{"srs":{']])("is not overwritten when it holds %s", async (_, text) => {
    vi.stubGlobal("showSaveFilePicker", () => {});
    const disk = { text };
    const idb = fakeIdb();
    await idb.set("fileHandle", diskHandle(disk));
    const p = make({ idb, file: persist.makeFileBackend(idb) });
    expect(await p.mirror(saved(50))).toEqual({ file: "unreadable" });
    expect(disk.text).toBe(text);
    vi.stubGlobal("showOpenFilePicker", async () => [diskHandle(disk)]);
    await expect(p.linkFile(saved(50), { existing: true })).rejects.toThrow(/other than Motif progress/);
    expect(disk.text).toBe(text);
  });

  it("is not overwritten unread when permission comes back just after the read was refused", async () => {
    vi.stubGlobal("showSaveFilePicker", () => {});
    const disk = { text: JSON.stringify(copy({ a: 1, b: 1 })) };
    const held = disk.text;
    const idb = fakeIdb();
    const answers = ["prompt", "granted"];
    await idb.set("fileHandle", Object.assign(diskHandle(disk), { queryPermission: async () => answers.shift() || "granted" }));
    const p = make({ idb, file: persist.makeFileBackend(idb) });
    expect(await p.mirror(copy({ a: 1 }))).toEqual({ file: "needsPermission" });
    expect(disk.text).toBe(held);
  });

  it("is not overwritten when it can't be read just now, and is once empty", async () => {
    vi.stubGlobal("showSaveFilePicker", () => {});
    const disk = { text: "", isLocked: true };
    const idb = fakeIdb();
    await idb.set("fileHandle", diskHandle(disk));
    const p = make({ idb, file: persist.makeFileBackend(idb) });
    expect(await p.mirror(saved(50))).toEqual({ file: "error" });
    expect(disk.text).toBe("");
    disk.isLocked = false;
    expect(await p.mirror(saved(50))).toEqual({ file: "ok" });
    expect(JSON.parse(disk.text).savedAt).toBe(50);
  });

  it("is written one save at a time, so an earlier save can't finish last", async () => {
    const file = fakeFile();
    file.preload("{}");
    const write = file.write;
    let slow = true;
    file.write = async (text) => { if (slow) { slow = false; await new Promise((resolve) => setTimeout(resolve, 5)); } return write(text); };
    const p = make({ idb: fakeIdb(), file });
    await Promise.all([p.mirror(copy({ a: 1 })), p.mirror(copy({ a: 2 }))]);
    expect(file.onDisk().versions).toEqual({ a: 2 });
  });
});

describe("persist - mirroring & linking", () => {
  it("mirror writes through to IndexedDB and the linked file", async () => {
    const idb = fakeIdb();
    const file = fakeFile();
    file.preload("{}");
    const p = make({ idb, file });
    expect(await p.mirror({ savedAt: 100, n: 7 })).toEqual({ file: "ok" });
    expect(await idb.get("progress")).toEqual({ savedAt: 100, n: 7 });
    const fromFile = await file.read(false);
    expect(fromFile.state.n).toBe(7);
  });

  it("init reports capabilities and link state", async () => {
    const file = fakeFile();
    const p = make({ idb: fakeIdb(), file });
    let status = await p.init();
    expect(status.persisted).toBe(true);
    expect(status.fileSupported).toBe(true);
    expect(status.fileLinked).toBe(false);
    await p.linkFile({ savedAt: 100 });
    status = await p.init();
    expect(status.fileLinked).toBe(true);
    expect(status.fileName).toBe("progress.json");
  });

  it("reconnectFile re-grants permission and reads", async () => {
    const file = fakeFile();
    file.preload(JSON.stringify({ savedAt: 30 }));
    file.setPerm("prompt");
    const p = make({ idb: fakeIdb(), file });
    const status = await p.init();
    expect(status.needsPermission).toBe(true);
    const r = await p.reconnectFile();
    expect(r.state).toEqual({ savedAt: 30 });
  });

  it("degrades to no-ops when no backends are available", async () => {
    const none = { available: () => false, get: async () => null, set: async () => false, del: async () => false };
    const noFile = { supported: () => false, read: async () => ({ state: null, linked: false }), write: async () => false, link: async () => ({}), unlink: async () => {}, getHandle: async () => null };
    const p = make({ idb: none, file: noFile });
    await expect(p.mirror({ savedAt: 1 })).resolves.toEqual({ file: "unlinked" });
    expect(await p.readCopies()).toEqual([]);
  });
});

describe("persist - linking a file that already holds progress", () => {
  it("writes this device's progress into a new or empty file", async () => {
    const file = fakeFile();
    const p = make({ idb: fakeIdb(), file });
    const r = await p.linkFile(saved(7, { who: "device" }));
    expect(r.existing).toBeUndefined();
    expect((await file.read(false)).state.who).toBe("device");
  });

  it("links a file that holds progress, and saves to it, only once the caller keeps it", async () => {
    const file = fakeFile(saved(40, { totalAnswered: 43, who: "file" }));
    const p = make({ idb: fakeIdb(), file });
    const r = await p.linkFile({ savedAt: 90, totalAnswered: 0, srs: {}, settings: {} });
    expect(r.existing.totalAnswered).toBe(43);
    await p.mirror(saved(91, { who: "device" }));
    expect(file.onDisk().who).toBe("file");
    await r.keep(saved(92, { who: "device" }));
    expect(file.onDisk().who).toBe("device");
  });

  it("refuses a file written by a newer version and does not link it", async () => {
    const file = fakeFile(saved(40, { stateVersion: 99 }));
    const p = make({ idb: fakeIdb(), file });
    await expect(p.linkFile(saved(7))).rejects.toThrow("newer version");
    expect((await file.read(false)).linked).toBe(false);
  });

  it("asks before linking a file to an old backup restored over what it holds", async () => {
    const run = { versions: { r: 1 } };
    const file = fakeFile(saved(40, { versions: { r: 5 } }));
    const p = make({ idb: fakeIdb(), file });
    expect((await p.linkFile(saved(50, { ...run, epoch: { n: 1, id: "e" } }))).existing).toBeTruthy();
    expect((await p.linkFile(saved(50, run))).existing).toBeUndefined();
  });

  it("reports a linked file whose permission has lapsed", async () => {
    const file = fakeFile();
    file.preload("{}");
    file.setPerm("prompt");
    const p = make({ idb: fakeIdb(), file });
    expect(await p.mirror(saved(1))).toEqual({ file: "needsPermission" });
  });
});

describe("persist - IndexedDB backend", () => {
  function stubIndexedDB() {
    const data = new Map();
    const opened = [];
    const indexedDB = {
      open() {
        const db = {
          closed: false,
          close() { this.closed = true; },
          transaction() {
            if (this.closed) throw new DOMException("The database connection is closing.", "InvalidStateError");
            const t = {};
            const run = (result) => { const r = { result }; queueMicrotask(() => t.oncomplete()); return r; };
            t.objectStore = () => ({
              get: (k) => run(data.get(k)),
              put: (v, k) => run(data.set(k, v)),
              delete: (k) => run(data.delete(k)),
            });
            return t;
          },
        };
        opened.push(db);
        const req = {};
        queueMicrotask(() => { req.result = db; req.onsuccess(); });
        return req;
      },
    };
    return { indexedDB, opened };
  }


  it("reuses one connection across reads and writes", async () => {
    const stub = stubIndexedDB();
    vi.stubGlobal("indexedDB", stub.indexedDB);
    const idb = persist.makeIdbBackend();
    await Promise.all([idb.set("a", 1), idb.set("b", 2)]);
    expect(await idb.get("a")).toBe(1);
    expect(stub.opened).toHaveLength(1);
  });

  it("reopens a connection the browser closed without telling it", async () => {
    const stub = stubIndexedDB();
    vi.stubGlobal("indexedDB", stub.indexedDB);
    const idb = persist.makeIdbBackend();
    await idb.set("a", 1);
    stub.opened[0].closed = true;
    expect(await idb.get("a")).toBe(1);
    expect(stub.opened).toHaveLength(2);
  });

  it("closes for another tab's upgrade and reopens on the next call", async () => {
    const stub = stubIndexedDB();
    vi.stubGlobal("indexedDB", stub.indexedDB);
    const idb = persist.makeIdbBackend();
    await idb.set("a", 1);
    stub.opened[0].onversionchange();
    expect(stub.opened[0].closed).toBe(true);
    expect(await idb.get("a")).toBe(1);
    expect(stub.opened).toHaveLength(2);
  });
});
