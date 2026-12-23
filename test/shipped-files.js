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
