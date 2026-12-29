// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect, vi } from "vitest";
import { memoryStore } from "./memory-store.js";

const gistModule = globalThis.MTT.gist;

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => typeof body === "string" ? body : JSON.stringify(body),
  };
}

describe("GitHub Gist sync credentials", () => {
  it("keeps one-time connection and automatic return visits functional", async () => {
    const storage = memoryStore();
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response([{ id: "gist-7", description: "music-theory-trainer-progress" }]));
    const gist = gistModule.create({ storage, fetch });

    const connected = await gist.connect("ghp_example_secret");

    expect(connected).toEqual({ username: "learner", gistId: "gist-7" });
    expect(gist.getStatus()).toMatchObject({ connected: true, gistId: "gist-7" });
    expect(storage.snapshot()).toEqual({
      "mtt.gh.token": "ghp_example_secret",
      "mtt.gh.gistId": "gist-7",
      "mtt.gh.sync": JSON.stringify({ undecided: true }),
    });
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer ghp_example_secret");
  });

  it("retains nothing when account or Gist validation fails", async () => {
    const storage = memoryStore();
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response({ message: "Service unavailable" }, 503));
    const gist = gistModule.create({ storage, fetch });

    await expect(gist.connect("ghp_example_secret")).rejects.toThrow("Service unavailable");
    expect(gist.isConnected()).toBe(false);
    expect(storage.snapshot()).toEqual({});
  });

  it("saves a token that can only edit Gists, and refuses one that can do more", async () => {
    const connect = async (scopes) => {
      const storage = memoryStore();
      const headers = new Headers({ "X-OAuth-Scopes": scopes });
      const fetch = vi.fn()
        .mockResolvedValueOnce({ ...response({ login: "learner" }), headers })
        .mockResolvedValueOnce({ ...response([]), headers });
      const error = await gistModule.create({ storage, fetch }).connect("ghp_example_secret").then(() => null, (e) => e.message);
      return { error, saved: storage.snapshot() };
    };

    expect(await connect("gist")).toEqual({ error: null, saved: { "mtt.gh.token": "ghp_example_secret" } });
    const refused = await connect("gist, repo, user");
    expect(refused.error).toContain("(repo, user)");
    expect(refused.saved).toEqual({});
  });

  it("reports blocked browser storage instead of claiming to be connected", async () => {
    const storage = {
      getItem: () => null,
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => {},
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response([]));
    const gist = gistModule.create({ storage, fetch });

    await expect(gist.connect("ghp_example_secret")).rejects.toThrow("could not save");
    expect(gist.isConnected()).toBe(false);
  });

  it("disconnect removes both the credential and Gist identifier", () => {
    const storage = memoryStore({
      "mtt.gh.token": "ghp_example_secret",
      "mtt.gh.gistId": "gist-7",
    });
    const gist = gistModule.create({ storage, fetch: vi.fn() });

    gist.disconnect();

    expect(gist.getStatus()).toMatchObject({ connected: false, gistId: null, lastSuccess: null, error: null });
    expect(storage.snapshot()).toEqual({});
  });

  it("redacts a credential if an upstream error reflects it", async () => {
    const storage = memoryStore();
    const fetch = vi.fn().mockResolvedValue(response({ message: "Rejected ghp_example_secret" }, 403));
    const gist = gistModule.create({ storage, fetch });

    await expect(gist.connect("ghp_example_secret")).rejects.toThrow("Rejected [redacted]");
    expect(storage.snapshot()).toEqual({});
  });

  it("creates one private progress Gist and remembers its identifier", async () => {
    const storage = memoryStore({ "mtt.gh.token": "ghp_example_secret" });
    const fetch = vi.fn().mockResolvedValue(response({ id: "gist-new" }));
    const gist = gistModule.create({ storage, fetch });

    await gist.push({ versions: { a: 9 }, totalAnswered: 4 });

    const [, options] = fetch.mock.calls[0];
    const requestBody = JSON.parse(options.body);
    expect(options.method).toBe("POST");
    expect(requestBody.public).toBe(false);
    expect(JSON.parse(requestBody.files["progress.json"].content)).toEqual({ versions: { a: 9 }, totalAnswered: 4 });
    expect(storage.snapshot()["mtt.gh.gistId"]).toBe("gist-new");
  });

  it("finds an existing progress Gist past the first page of results", async () => {
    const storage = memoryStore();
    const page1 = Array.from({ length: 100 }, (_, i) => ({ id: "other-" + i, description: "notes" }));
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ login: "learner" }))
      .mockResolvedValueOnce(response(page1))
      .mockResolvedValueOnce(response([{ id: "gist-late", description: "music-theory-trainer-progress" }]));
    const gist = gistModule.create({ storage, fetch });

    const connected = await gist.connect("ghp_example_secret");

    expect(connected.gistId).toBe("gist-late");
    expect(fetch.mock.calls[2][0]).toContain("page=2");
  });
});

describe("GitHub Gist lookups", () => {
  it("doesn't connect when the list of Gists can't be read, as it may hold one already", async () => {
    const storage = memoryStore();
    const fetch = vi.fn().mockResolvedValueOnce(response({ login: "learner" })).mockResolvedValue(response({}));
    const gist = gistModule.create({ storage, fetch });
    await expect(gist.connect("ghp_example_secret")).rejects.toThrow("Could not read");
    expect(gist.isConnected()).toBe(false);
  });

  it("reads the Gist afresh, not from the browser's cache", async () => {
    const storage = memoryStore({ [gistModule.TOKEN_KEY]: "ghp_x", [gistModule.GIST_ID_KEY]: "gist-7" });
    const fetch = vi.fn().mockResolvedValue(response({ files: {} }));
    await gistModule.create({ storage, fetch }).pull();
    expect(fetch.mock.lastCall[1].cache).toBe("no-store");
  });
});

describe("GitHub Gist sync status", () => {
  it("sends a change made while an upload is under way", async () => {
    const storage = memoryStore({ [gistModule.TOKEN_KEY]: "ghp_x", [gistModule.GIST_ID_KEY]: "gist-7" });
    const state = { versions: { a: 50 } };
    const gist = gistModule.create({ storage, fetch: async () => { state.versions = { a: 60 }; return response({}); } });
    await gist.push(state);
    expect(gist.needsPush(state)).toBe(true);
  });

  const CONNECTED = { "mtt.gh.token": "ghp_example_secret", "mtt.gh.gistId": "gist-7" };

  function gistWith(body) {
    return response({ files: { "progress.json": { content: JSON.stringify(body) } } });
  }

  it("records the last success and skips a push the Gist already holds", async () => {
    const storage = memoryStore(CONNECTED);
    const fetch = vi.fn().mockResolvedValueOnce(gistWith({ stateVersion: 4, versions: { a: 50 }, srs: {} })).mockResolvedValue(response({}));
    const gist = gistModule.create({ storage, fetch, now: () => 1234 });

    await gist.pull();

    expect(gist.getStatus()).toMatchObject({ lastSuccess: 1234, error: null });
    expect(gist.needsPush({ versions: { a: 50 } })).toBe(false);
    expect(gist.needsPush({ versions: { a: 60 } })).toBe(true);
    await gist.push({ versions: { a: 60 } });
    expect(gist.needsPush({ versions: { a: 60 } })).toBe(false);
  });

  it("keeps a failure visible until the next success, flagging a rejected token", async () => {
    const storage = memoryStore(CONNECTED);
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ message: "Bad credentials" }, 401))
      .mockResolvedValueOnce(response({}));
    const gist = gistModule.create({ storage, fetch, now: () => 9 });

    await expect(gist.push({ versions: { a: 1 } })).rejects.toThrow("Bad credentials");
    expect(gist.getStatus()).toMatchObject({ error: "Bad credentials", authError: true, lastSuccess: null });

    await gist.push({ versions: { a: 1 } });
    expect(gist.getStatus()).toMatchObject({ error: null, authError: false, lastSuccess: 9 });
  });
});
