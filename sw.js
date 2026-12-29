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

// Filled in by scripts/package-site.mjs, with the same values as files.json:
// { date, shell: { path: hash }, onUse: { path: hash } }. In a working copy it is
// blank and the worker does nothing.
const BUILD = null;

const CACHE_PREFIX = "motif-shell-";
const CACHE = CACHE_PREFIX + "v3";

// Long enough for a slow but working connection to answer.
const CHECK_TIMEOUT_MS = 1500;
// A release usually changes a few small files. A bigger one on a slow connection can wait for the next launch.
const FETCH_TIMEOUT_MS = 3000;

const base = new URL("./", self.location.href).href;
const fileKey = (path, hash) => `${base}${path}?hash=${hash}`;
const PAGE_KEY = `${base}?page=`;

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

/** The site's build once it is stored, if it is newer than this worker's and arrives in time. */
async function newerBuild(cache) {
  const site = await within(CHECK_TIMEOUT_MS, async (signal) => {
    const response = await fetch(base + "files.json", { cache: "no-cache", signal });
    return response.json();
  });
  if (!(Date.parse(site.date) > Date.parse(BUILD.date))) return null;
  await within(FETCH_TIMEOUT_MS, (signal) => complete(cache, site, signal));
  return site;
}

// The build each open page started on. Also stored, as the browser stops an idle
// worker, and a newer one can take over while the page is open.
const pages = new Map();

function openPage(id) {
  const opening = (async () => {
    const cache = await caches.open(CACHE);
    const build = await newerBuild(cache).catch(() => null) || BUILD;
    await cache.put(PAGE_KEY + id, new Response(JSON.stringify(build)));
    return build;
  })().catch(() => BUILD);
  pages.set(id, opening);
  return opening;
}

function buildOf(id) {
  if (!pages.has(id)) {
    pages.set(id, caches.open(CACHE)
      .then((cache) => cache.match(PAGE_KEY + id))
      .then((stored) => (stored ? stored.json() : BUILD))
      .catch(() => BUILD));
  }
  return pages.get(id);
}

async function answer(request, path, building) {
  const build = await building;
  const hash = build.shell[path] || build.onUse[path];
  if (!hash) return fetch(request);
  try {
    const cache = await caches.open(CACHE);
    return await cache.match(fileKey(path, hash)) || await download(cache, path, hash);
  } catch {
    return fetch(request);
  }
}

async function forgetClosedPages(cache) {
  const open = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map((client) => client.id));
  const closed = (await cache.keys()).map((request) => request.url)
    .filter((url) => url.startsWith(PAGE_KEY))
    .filter((url) => !open.has(url.slice(PAGE_KEY.length)) && !pages.has(url.slice(PAGE_KEY.length)));
  await Promise.all(closed.map((url) => cache.delete(url)));
}

/** Drops the files that neither this worker's build nor an open page uses. */
async function dropUnusedFiles(cache) {
  const urls = (await cache.keys()).map((request) => request.url);
  const opened = urls.filter((url) => url.startsWith(PAGE_KEY));
  const builds = [BUILD, ...await Promise.all(opened.map(async (url) => (await cache.match(url)).json()))];
  const used = new Set(builds
    .flatMap((build) => Object.entries({ ...build.shell, ...build.onUse }))
    .map(([path, hash]) => fileKey(path, hash)));
  await Promise.all(urls.filter((url) => !used.has(url) && !opened.includes(url)).map((url) => cache.delete(url)));
}

if (BUILD) {
  self.addEventListener("install", (event) => {
    event.waitUntil(caches.open(CACHE)
      .then((cache) => complete(cache, BUILD))
      .then(() => self.skipWaiting()));
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
      const names = await caches.keys();
      await Promise.all(names
        .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
        .map((name) => caches.delete(name)));
      const cache = await caches.open(CACHE);
      await forgetClosedPages(cache);
      await dropUnusedFiles(cache);
      await self.clients.claim();
    })());
  });

  self.addEventListener("fetch", (event) => {
    const { request, clientId, resultingClientId } = event;
    const path = request.method === "GET" ? pathOf(request.url) : null;
    if (!path) return;
    // Safari 15 does not say which page a navigation opens, so it keeps to this worker's build.
    const opening = request.mode === "navigate" && path === "index.html" && resultingClientId;
    const build = opening ? openPage(resultingClientId) : buildOf(clientId);
    event.respondWith(answer(request, path, build));
    if (opening) event.waitUntil(build.then(() => caches.open(CACHE)).then(forgetClosedPages).catch(() => {}));
  });
}
