// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The app's own source files, for tests that read them as text.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

/** Every script under src/ but the vendored ones, by its path from the root. */
export const shipped = fs.readdirSync(path.join(root, "src"), { recursive: true })
  .map((f) => path.posix.join("src", f.split(path.sep).join("/")))
  .filter((f) => f.endsWith(".js") && !f.startsWith("src/vendor/"));

export const ENTRY = "src/main.js";
const IMPORT = /^\s*import\s+(?:[\w$]+\s+from\s+)?"([^"]+)";?\s*$/gm;
const DYNAMIC_IMPORT = /\bimport\("(\.{1,2}\/[^"]+)"\)/g;
export const specifiers = (file, { atStartup = false } = {}) => [IMPORT, ...(atStartup ? [] : [DYNAMIC_IMPORT])].flatMap((re) => [...read(file).matchAll(re)]).map((m) => m[1]);
export const resolve = (from, spec) => path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));

/** What each module reached from main.js imports; with `atStartup`, only those that load before it runs. */
export function importGraph({ atStartup = false } = {}) {
  const graph = new Map();
  const visit = (file) => {
    if (graph.has(file)) return;
    const deps = specifiers(file, { atStartup }).map((s) => resolve(file, s));
    graph.set(file, deps);
    deps.forEach(visit);
  };
  visit(ENTRY);
  return graph;
}
