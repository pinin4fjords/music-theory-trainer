// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The site as it is published, packaged into a temporary folder.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { root } from "./shipped-files.js";

export function packageSite() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "motif-site-"));
  const dir = path.join(temp, "site");
  execFileSync(process.execPath, [path.join(root, "scripts/package-site.mjs"), dir]);
  return { dir, remove: () => fs.rmSync(temp, { recursive: true, force: true }) };
}
