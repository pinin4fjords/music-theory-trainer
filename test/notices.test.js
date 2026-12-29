// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Everyone whose work Motif is built on is thanked: the tools in the notices, and the studies
 * behind the review schedule on the Credits page. Every source file carries its licence.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { read, root } from "./shipped-files.js";

describe("credits", () => {
  it("the notices name every development tool", () => {
    const notices = read("THIRD_PARTY_NOTICES.md");
    const tools = Object.keys(JSON.parse(read("package.json")).devDependencies);
    expect(tools.filter((tool) => !notices.includes(`\`${tool}\``))).toEqual([]);
  });

  it("the Credits page links every study that the learning design notes draw on", () => {
    const research = read("docs/learning-design.md").split("## Research behind the schedule")[1].split("\n## ")[0];
    const studies = [...research.matchAll(/\]\((https?:[^)]+)\)/g)].map((m) => m[1]);
    expect(studies.length).toBeGreaterThan(0);
    const page = read("src/ui/views/credits.js");
    expect(studies.filter((url) => !page.includes(url))).toEqual([]);
  });
});

describe("licence headers", () => {
  const ADAPTED = "src/content/aural/excerpts-analysed.js";
  const sources = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter((file) => /\.(js|mjs|ts|css|html|py|ly)$/.test(file) && !file.startsWith("src/vendor/") && existsSync(path.join(root, file)));

  it("every source file names its copyright holder and licence at the top", () => {
    expect(sources).toContain(ADAPTED);
    const unmarked = sources.filter((file) => {
      const top = read(file).split("\n", 3).join("\n");
      const licence = file === ADAPTED ? "CC-BY-SA-4.0" : "GPL-3.0-or-later";
      return !top.includes("SPDX-FileCopyrightText: ") || !top.includes(`SPDX-License-Identifier: ${licence}`);
    });
    expect(unmarked).toEqual([]);
  });
});
