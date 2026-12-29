// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ENTRY, importGraph, read, resolve, root, shipped, specifiers } from "./shipped-files.js";

// Shipped outside the import graph: theme-boot.js is a classic script that runs
// in <head> before first paint; the worklet is loaded by audioWorklet.addModule.
const OUTSIDE = ["src/theme-boot.js", "src/audio-capture-worklet.js"];

// Files a module asks for by path at runtime (vendor scripts it injects, the
// worklet it adds), written as "src/..." relative to index.html.
function onDemand(files) {
  return [...new Set(files.flatMap((f) => [...read(f).matchAll(/"(src\/[^"]+\.js)"/g)].map((m) => m[1])))];
}

describe("index.html", () => {
  it("draws the logo's note as the app icon does", () => {
    const [, note] = /<g fill="#ffffff">(.+?)<\/g>/.exec(read("icons/icon.svg"));
    expect(read("index.html")).toContain(`aria-hidden="true"><g id="quaver">${note}</g></svg>Motif`);
  });

  it("loads theme-boot.js as a classic script in <head> and main.js as the one module entry", () => {
    const html = read("index.html");
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    expect(scripts).toEqual([
      '<script src="src/theme-boot.js">',
      '<script type="application/ld+json">',
      '<script type="module" src="src/main.js">',
    ]);
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toContain('<script src="src/theme-boot.js">');
    expect(head).not.toContain("src/main.js");
  });

  it("shows a message in <main> for a page whose modules never load", () => {
    const main = read("index.html").match(/<main id="main"[^>]*>([\s\S]*?)<\/main>/)[1];
    expect(main).toMatch(/class="[^"]*\bboot-fallback\b/);
    expect(main).toMatch(/npm start/);
  });
});

describe("what search engines and link previews read", () => {
  const html = read("index.html");
  const [, title] = /<title>(.+?)<\/title>/.exec(html);
  const [, description] = /<meta name="description" content="([^"]+)"/.exec(html);

  it("says the same thing in every place", () => {
    const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
    expect(html).toContain(`<meta property="og:title" content="${title}">`);
    expect(html).toContain(`<meta property="og:description" content="${description}">`);
    expect(html).toContain(`<link rel="canonical" href="${data.url}">`);
    expect(read("site/sitemap.xml")).toContain(`<loc>${data.url}</loc>`);
    expect(data.description).toBe(description);
  });
});

describe("module graph", () => {
  it("imports by relative path with the .js extension, to files that exist", () => {
    for (const file of shipped.filter((f) => !OUTSIDE.includes(f))) {
      for (const spec of specifiers(file)) {
        expect(spec, `${file}: ${spec}`).toMatch(/^\.\.?\/.*\.js$/);
        expect(fs.existsSync(path.join(root, resolve(file, spec))), `${file}: ${spec}`).toBe(true);
      }
    }
  });

  it("reaches every file under src/ from main.js, apart from theme-boot.js and the worklet", () => {
    const reachable = new Set(importGraph().keys());
    for (const file of shipped) {
      if (OUTSIDE.includes(file)) expect(reachable.has(file), file).toBe(false);
      else expect(reachable.has(file), `${file} is not imported by anything reachable from ${ENTRY}`).toBe(true);
    }
  });

  it("asks at runtime only for files that exist", () => {
    const lazy = onDemand([...importGraph().keys()]);
    expect(lazy).toEqual(expect.arrayContaining(["src/vendor/vexflow-bravura.js", "src/audio-capture-worklet.js"]));
    for (const file of lazy) expect(fs.existsSync(path.join(root, file)), file).toBe(true);
  });

  it("keeps theme-boot.js and the worklet free of imports and exports", () => {
    for (const file of OUTSIDE) {
      expect(read(file), file).not.toMatch(/^\s*(import|export)\b/m);
    }
  });

  it("wires modules with imports, never through a global MTT namespace", () => {
    for (const file of shipped) {
      expect(read(file), file).not.toMatch(/\bMTT\b/);
      expect(read(file), file).not.toMatch(/\bmodule\.exports\b|\brequire\(/);
    }
  });
});
