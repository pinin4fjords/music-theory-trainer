/**
 * Everyone whose work Motif is built on is thanked: the tools in the notices, and the studies
 * behind the review schedule on the Credits page.
 */
import { describe, it, expect } from "vitest";
import { read } from "./shipped-files.js";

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
