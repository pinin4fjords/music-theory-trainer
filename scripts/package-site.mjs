/* Copies the files the live site needs into a folder, for GitHub Pages.
 *
 * Usage: node scripts/package-site.mjs <folder>   (the folder must not exist)
 */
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

const worker = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const shell = [...worker.matchAll(/^\s*"([^"]+)",$/gm)].map((m) => m[1]);
if (!shell.includes("index.html")) throw new Error("Could not read the SHELL list in sw.js");

for (const file of [...shell, "sw.js", ...LICENCES]) {
  fs.cpSync(path.join(root, file), path.join(out, file), { recursive: true });
}
console.log(`Packaged ${shell.length} app files, sw.js and the licences into ${out}`);
