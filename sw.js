// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* sw.js - offline support.
 *
 * Keeps the whole app on the device, and opens each page on one complete build.
 * Opening the app asks the site once, through files.json, whether it has a newer
 * build. If so, the files that differ are fetched before the page starts. If the
 * site can't be reached or is too slow, the page opens on the build already here,
 * and the browser's own update of this worker brings the newer one for next time.
 *
 * Files are stored under a hash of their contents, so two builds share what they
 * have in common, and each page keeps to the build it opened on. Files that few
 * learners need (`onUse`) are kept only once they have been used.
 */
"use strict";

// Filled in by scripts/package-site.mjs with the contents of files.json:
// { id, date, shell: { path: hash }, onUse: { path: hash } }. In a working copy it
// is blank, and the worker leaves every request to the network.
const BUILD = null;

const CACHE_PREFIX = "motif-";
const FILES = CACHE_PREFIX + "shell-v3";
const PAGES = CACHE_PREFIX + "pages-v1";

// Long enough for a slow but working connection to answer.
const CHECK_TIMEOUT_MS = 1500;
// A release usually changes a few small files. A bigger one on a slow connection can wait for the next launch.
const FETCH_TIMEOUT_MS = 3000;
// A newer worker waits for this one's events to end before it takes over. If that happens while a page is
// loading, the browser can leave a request unanswered and the page blank, so each launch holds it off.
const LAUNCH_HOLD_MS = 10000;

const base = new URL("./", self.location.href).href;
const fileKey = (path, hash) => `${base}${path}?hash=${hash}`;

/** The file a URL asks for, or null outside the app. It routes by hash, so the scope root is index.html. */
function pathOf(address) {
  const { origin, pathname } = new URL(address);
  const url = origin + pathname;
  return url.startsWith(base) ? url.slice(base.length) || "index.html" : null;
}

async function within(ms, work) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await work(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

// Servers can go on answering with a file's old contents for minutes after a deploy.
async function download(cache, path, hash, signal) {
  const response = await fetch(base + path, { cache: "no-cache", signal });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const body = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  const found = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (!found.startsWith(hash)) throw new Error(`${path} is from another build`);
  const file = new Response(body, { headers: { "Content-Type": response.headers.get("Content-Type") || "" } });
  await cache.put(fileKey(path, hash), file.clone());
  return file;
}

/** Stores every file the build needs to start and to work offline. */
async function complete(cache, build, signal) {
  const stored = new Set((await cache.keys()).map((request) => request.url));
  await Promise.all(Object.entries(build.shell)
    .filter(([path, hash]) => !stored.has(fileKey(path, hash)))
    .map(([path, hash]) => download(cache, path, hash, signal)));
}

// The build each open page started on, and the newest one a page has opened on.
// They are stored because the browser stops an idle worker, and a newer worker can
// take over while a page is open.
const PAGE_KEY = `${base}?page=`;
const NEWEST = "newest";
const pages = new Map();

async function remember(id, build) {
  await (await caches.open(PAGES)).put(PAGE_KEY + id, new Response(JSON.stringify(build)));
  return build;
}

async function recall(id) {
  const stored = await (await caches.open(PAGES)).match(PAGE_KEY + id);
  return stored ? stored.json() : null;
}

/** The site's build if it is newer and arrives in time, otherwise the newest one here. */
async function newestBuild() {
  const held = await recall(NEWEST) || BUILD;
  try {
    const site = await within(CHECK_TIMEOUT_MS, async (signal) => {
      const response = await fetch(base + "files.json", { cache: "no-cache", signal });
      return response.json();
    });
    if (!(Date.parse(site.date) > Date.parse(held.date))) return held;
    const cache = await caches.open(FILES);
    await within(FETCH_TIMEOUT_MS, (signal) => complete(cache, site, signal));
    return await remember(NEWEST, site);
  } catch {
    return held;
  }
}

function openPage(id) {
  pages.set(id, newestBuild().then((build) => remember(id, build)).catch(() => BUILD));
  return pages.get(id);
}

function buildOf(id) {
  if (!id) return Promise.resolve(BUILD);
  if (!pages.has(id)) pages.set(id, recall(id).then((build) => build || remember(id, BUILD)).catch(() => BUILD));
  return pages.get(id);
}

async function answer(request, path, building) {
  const build = await building;
  const hash = build.shell[path] || build.onUse[path];
  if (!hash) return fetch(request);
  try {
    const cache = await caches.open(FILES);
    return await cache.match(fileKey(path, hash)) || await download(cache, path, hash);
  } catch {
    return fetch(request);
  }
}

const openPages = async () => (await self.clients.matchAll({ includeUncontrolled: true })).map((client) => client.id);

async function forgetClosedPages() {
  // A page that is only now opening is not among the browser's clients yet, but is in `pages`.
  const kept = new Set([NEWEST, ...await openPages(), ...pages.keys()].map((id) => PAGE_KEY + id));
  const cache = await caches.open(PAGES);
  await Promise.all((await cache.keys()).filter(({ url }) => !kept.has(url)).map(({ url }) => cache.delete(url)));
}

/** Drops the files that neither this worker's build nor an open page uses. */
async function dropUnusedFiles() {
  const [files, records] = await Promise.all([caches.open(FILES), caches.open(PAGES)]);
  const builds = await Promise.all((await records.keys()).map(async ({ url }) => (await records.match(url)).json()));
  const used = new Set([BUILD, ...builds]
    .flatMap((build) => Object.entries({ ...build.shell, ...build.onUse }))
    .map(([path, hash]) => fileKey(path, hash)));
  await Promise.all((await files.keys()).filter(({ url }) => !used.has(url)).map(({ url }) => files.delete(url)));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    if (BUILD) await complete(await caches.open(FILES), BUILD);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const kept = BUILD ? [FILES, PAGES] : [];
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && !kept.includes(name))
      .map((name) => caches.delete(name)));
    if (BUILD) {
      // The site may have gone back to an older build, which this worker then carries.
      await (await caches.open(PAGES)).delete(PAGE_KEY + NEWEST);
      await forgetClosedPages();
      // Pages opened before there was a worker have no record yet.
      await Promise.all((await openPages()).map(buildOf));
      await dropUnusedFiles();
    }
    await self.clients.claim();
  })());
});

if (BUILD) {
  self.addEventListener("fetch", (event) => {
    const { request, clientId, resultingClientId } = event;
    const path = request.method === "GET" ? pathOf(request.url) : null;
    if (!path) return;
    const launch = request.mode === "navigate" && path === "index.html";
    // Safari 15 does not say which page a navigation opens, so it keeps to this worker's build.
    const build = launch && resultingClientId ? openPage(resultingClientId) : buildOf(clientId);
    event.respondWith(answer(request, path, build));
    if (launch) {
      event.waitUntil(build
        .then(() => new Promise((resolve) => setTimeout(resolve, LAUNCH_HOLD_MS)))
        .then(forgetClosedPages)
        .catch(() => {}));
    }
  });
}
