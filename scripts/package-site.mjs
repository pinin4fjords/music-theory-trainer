// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Copies the files the live site needs into a folder, for GitHub Pages, and
 * marks them with the commit they come from.
 *
 * Usage: node scripts/package-site.mjs <folder>   (the folder must not exist)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2];
if (!target) {
  console.error("Usage: node scripts/package-site.mjs <folder>");
  process.exit(1);
}
const out = path.resolve(target);
fs.mkdirSync(out);

// The licences of the code, fonts and music have to be distributed with them.
const LICENCES = ["LICENSE", "THIRD_PARTY_NOTICES.md", "src/vendor/licenses"];

// What search engines and link previews ask for, served from the top of the site.
const SITE = "site";

// Only iOS asks for a launch screen, and only one of them, so they are not kept for offline use.
const LAUNCH = "icons/launch";

const worker = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const shell = [...worker.matchAll(/^\s*"([^"]+)",$/gm)].map((m) => m[1]);
if (!shell.includes("index.html")) throw new Error("Could not read the SHELL list in sw.js");

for (const file of [...shell, "sw.js", LAUNCH, ...LICENCES]) {
  fs.cpSync(path.join(root, file), path.join(out, file), { recursive: true });
}
fs.cpSync(path.join(root, SITE), out, { recursive: true });

const [id, date] = execFileSync("git", ["log", "-1", "--abbrev=7", "--format=%h %cI"], { cwd: root, encoding: "utf8" }).trim().split(" ");
const build = JSON.stringify({ id, date });
const buildFile = path.join(out, "src/core/build.js");
const blank = fs.readFileSync(buildFile, "utf8");
const filled = blank.replace(/^const build = .*;$/m, `const build = ${build};`);
if (filled === blank) throw new Error("Could not fill in src/core/build.js");
fs.writeFileSync(buildFile, filled);
fs.writeFileSync(path.join(out, "version.json"), build + "\n");
// A browser installs a new service worker, and so a whole new offline copy, only when sw.js differs.
fs.appendFileSync(path.join(out, "sw.js"), `// Build ${id}\n`);

console.log(`Packaged ${shell.length} app files, sw.js and the licences for build ${id} into ${out}`);
