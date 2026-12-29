// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Copies the files the live site needs into a folder, for GitHub Pages, marks
 * them with the commit they come from, and lists them for the service worker.
 *
 * Usage: node scripts/package-site.mjs <folder>   (the folder must not exist)
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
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

// Large, and few learners need them all, so each is kept for offline use only once it has been used.
const INSTRUMENTS = "src/vendor/instruments/";

const filesIn = (dir) => fs.readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));
const scripts = filesIn("src").filter((file) => file.endsWith(".js"));
const shell = [
  "index.html", "styles.css", "manifest.webmanifest",
  ...filesIn("icons").filter((file) => !file.startsWith(LAUNCH + "/")),
  ...scripts.filter((file) => !file.startsWith(INSTRUMENTS)),
].sort();
const onUse = scripts.filter((file) => file.startsWith(INSTRUMENTS)).sort();

for (const file of [...shell, ...onUse, "sw.js", LAUNCH, ...LICENCES]) {
  fs.cpSync(path.join(root, file), path.join(out, file), { recursive: true });
}
fs.cpSync(path.join(root, SITE), out, { recursive: true });

function fillIn(file, blank, value) {
  const at = path.join(out, file);
  const source = fs.readFileSync(at, "utf8");
  const filled = source.replace(blank, () => value);
  if (filled === source) throw new Error(`Could not fill in ${file}`);
  fs.writeFileSync(at, filled);
}

const [id, date] = execFileSync("git", ["log", "-1", "--abbrev=7", "--format=%h %cI"], { cwd: root, encoding: "utf8" }).trim().split(" ");
const build = JSON.stringify({ id, date });
fillIn("src/core/build.js", /^const build = .*;$/m, `const build = ${build};`);
fs.writeFileSync(path.join(out, "version.json"), build + "\n");

// Of the files as published, so after the build is filled in. 64 bits is plenty to tell versions of a file apart.
const hashOf = (file) => createHash("sha256").update(fs.readFileSync(path.join(out, file))).digest("hex").slice(0, 16);
const hashes = (files) => Object.fromEntries(files.map((file) => [file, hashOf(file)]));
const listing = JSON.stringify({ id, date, shell: hashes(shell), onUse: hashes(onUse) });
fs.writeFileSync(path.join(out, "files.json"), listing + "\n");
fillIn("sw.js", /^const BUILD = null;$/m, `const BUILD = ${listing};`);

console.log(`Packaged ${shell.length + onUse.length} app files, sw.js and the licences for build ${id} into ${out}`);
