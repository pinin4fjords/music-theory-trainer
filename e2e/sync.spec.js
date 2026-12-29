// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import gist from "../src/core/gist.js";
import { test, expect, open, visit, learner, seedStorage, savedProgress as saved } from "./fixtures.js";

const TOKEN = "ghp_e2eFakeToken0123456789";
const GIST_ID = "e2e-gist";
const USE_GITHUB = "Use GitHub's progress on this device";

/**
 * Answers the GitHub API calls Gist sync makes, from an in-memory Gist, and
 * records each request. `fail` makes every call answer with that status.
 */
async function fakeGitHub(page, { remote = null, existing = !!remote, fail = null } = {}) {
  const gh = { remote, existing, fail, requests: [] };
  const json = (route, status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("https://api.github.com/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    gh.requests.push({ method: req.method(), path: url.pathname, body, auth: req.headers().authorization });
    if (gh.fail) return json(route, gh.fail, { message: gh.fail === 401 ? "Bad credentials" : "Server Error" });
    if (url.pathname === "/user") return json(route, 200, { login: "e2e-learner" });
    if (url.pathname === "/gists" && req.method() === "GET") {
      return json(route, 200, gh.existing ? [{ id: GIST_ID, description: gist.GIST_DESC }] : []);
    }
    if (url.pathname === "/gists" && req.method() === "POST") {
      gh.existing = true;
      gh.remote = JSON.parse(body.files[gist.GIST_FILE].content);
      return json(route, 201, { id: GIST_ID });
    }
    if (url.pathname === `/gists/${GIST_ID}` && req.method() === "GET") {
      return json(route, 200, { id: GIST_ID, files: gh.remote ? { [gist.GIST_FILE]: { content: JSON.stringify(gh.remote), truncated: false } } : {} });
    }
    if (url.pathname === `/gists/${GIST_ID}` && req.method() === "PATCH") {
      gh.remote = JSON.parse(body.files[gist.GIST_FILE].content);
      return json(route, 200, { id: GIST_ID });
    }
    return json(route, 404, { message: "Not Found" });
  });
  gh.writes = () => gh.requests.filter((r) => r.method === "POST" || r.method === "PATCH");
  return gh;
}

/** Starts the page already connected to the fake Gist. */
const connected = (page) => seedStorage(page, { [gist.TOKEN_KEY]: TOKEN, [gist.GIST_ID_KEY]: GIST_ID });

async function connect(page) {
  await page.getByText("Set up GitHub sync").click();
  await page.getByLabel("GitHub token").fill(TOKEN);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
}

test.describe("connecting", () => {
  test("a first connection creates one private Gist holding this device's progress", async ({ page }) => {
    const gh = await fakeGitHub(page);
    await open(page, "data");
    await connect(page);
    await expect(page.locator("#github-sync-area")).toContainText("Syncing automatically");

    const created = gh.writes();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ method: "POST", path: "/gists", auth: "Bearer " + TOKEN });
    expect(created[0].body).toMatchObject({ public: false, description: gist.GIST_DESC });
    expect(gh.remote.settings.grade).toBe(4);
  });

  test.describe("when both copies hold progress", () => {
    test.use({ savedState: learner({ savedAt: 1000, versions: { saved: 1000 }, totalAnswered: 5 }) });

    test("asks which to keep, and adopts the Gist's copy when chosen", async ({ page }) => {
      const gh = await fakeGitHub(page, { remote: learner({ savedAt: 500, versions: { saved: 500 }, totalAnswered: 40 }) });
      await open(page, "data");
      await connect(page);
      await expect(page.locator(".copy-choice")).toContainText("GitHub: 40 questions answered");
      await page.getByRole("button", { name: USE_GITHUB }).click();
      await expect(page.locator("#github-sync-area")).toContainText("Syncing automatically");

      expect((await saved(page)).totalAnswered).toBe(40);
      expect(gh.remote.totalAnswered).toBe(40);
    });

    test("waits for Your data to be opened again if the learner has moved on", async ({ page }) => {
      const gh = await fakeGitHub(page, { remote: learner({ savedAt: 500, versions: { saved: 500 }, totalAnswered: 40 }) });
      let answerGitHub;
      const held = new Promise((resolve) => { answerGitHub = resolve; });
      await page.route("https://api.github.com/user", async (route) => { await held; await route.fallback(); });

      await open(page, "data");
      await connect(page);
      await visit(page, "home");
      answerGitHub();
      await expect(page.locator("#home-data-title")).toHaveText("GitHub sync is waiting for you");
      await page.reload();
      await expect(page.locator("#home-data-title")).toHaveText("GitHub sync is waiting for you");
      expect(gh.writes()).toEqual([]);
      expect((await saved(page)).totalAnswered).toBe(5);

      await visit(page, "data");
      await page.getByRole("button", { name: USE_GITHUB }).click();
      await expect.poll(async () => (await saved(page)).totalAnswered).toBe(40);
    });
  });

  test("a rejected token is reported and not kept", async ({ page }) => {
    await fakeGitHub(page, { fail: 401 });
    await open(page, "data");
    await connect(page);
    await expect(page.locator("#pat-error")).toHaveText("Token not recognised - check you copied it in full.");
    expect(await page.evaluate((key) => localStorage.getItem(key), gist.TOKEN_KEY)).toBeNull();
  });
});

test.describe("syncing on load", () => {
  test.use({ savedState: learner({ savedAt: 1000, versions: { saved: 1000 }, totalAnswered: 5 }) });

  test("adopts a newer copy from the Gist without writing it back", async ({ page }) => {
    await connected(page);
    const gh = await fakeGitHub(page, { remote: learner({ savedAt: 2000, versions: { saved: 2000 }, totalAnswered: 70 }) });
    await open(page);
    await expect.poll(async () => (await saved(page)).totalAnswered).toBe(70);
    expect(gh.writes()).toEqual([]);
  });

  test("pushes this device's newer copy over an older Gist", async ({ page }) => {
    await connected(page);
    const gh = await fakeGitHub(page, { remote: learner({ savedAt: 500, versions: { saved: 500 }, totalAnswered: 2 }) });
    await open(page);
    await expect.poll(() => gh.writes().length).toBe(1);
    expect(gh.writes()[0].method).toBe("PATCH");
    expect(gh.remote).toMatchObject({ savedAt: 1000, totalAnswered: 5 });
    expect((await saved(page)).totalAnswered).toBe(5);
    await open(page, "data");
    await expect(page.locator("#github-sync-area")).toContainText("Syncing automatically");
    await expect(page.getByRole("button", { name: "Connect with a new token" })).toHaveCount(0);
  });

  test.describe("after practice on both devices", () => {
    test.use({ savedState: learner({ savedAt: 1000, versions: { here: 1 }, totalAnswered: 5, taught: { here: 1 } }) });

    test("combines this device's practice with another's", async ({ page }) => {
      await connected(page);
      const gh = await fakeGitHub(page, { remote: learner({ savedAt: 2000, versions: { there: 1 }, totalAnswered: 9, taught: { there: 1 } }) });
      await open(page);
      await expect.poll(() => gh.remote.taught).toEqual({ here: 1, there: 1 });
      expect((await saved(page)).taught).toEqual({ here: 1, there: 1 });
      expect(gh.writes()).toHaveLength(1);
    });
  });

  test("reports an API failure and keeps local progress", async ({ page }) => {
    await connected(page);
    await fakeGitHub(page, { fail: 500 });
    await open(page, "data");
    await expect(page.locator("#main")).toContainText("GitHub sync is failing");
    await expect(page.locator("#main")).toContainText("Server Error");
    expect((await saved(page)).totalAnswered).toBe(5);
  });

  test("offers a new token after the Gist rejects the saved one", async ({ page }) => {
    await connected(page);
    await fakeGitHub(page, { fail: 401 });
    await open(page, "data");
    await expect(page.locator("#main")).toContainText("Connect again with a new token");
    await expect(page.getByRole("button", { name: "Connect with a new token" })).toBeVisible();
  });
});
