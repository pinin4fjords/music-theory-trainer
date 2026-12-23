import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const css = read("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");

const TOKENS = [...css.matchAll(/(--text-[\w-]+)\s*:/g)].map((m) => m[1]);
const SIZE = new RegExp(`^(inherit|var\\((${TOKENS.join("|")})\\))$`);
const WEIGHT = /^(400|600|700|inherit)$/;
// Lettering inside a drawing is sized in the drawing's own units.
const DRAWN = /^(\.staff \.[\w-]+-mark|\.lab-visual-(label|value|small)|\.lab-(pitch-cents|spectrum-missing)|\.lab-string text|\.(csp|prs)-[\w-]+)$/;

/** Every innermost rule, as its selectors and its [property, value] pairs. */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selectors: selector.trim().split(/\s*,\s*/),
  declarations: body.split(";").map((d) => d.split(/:(.*)/s).map((s) => s?.trim())).filter(([, value]) => value),
}));

/** What is wrong with one declaration, or undefined. */
function fault(property, value) {
  if (property === "font-size" && !SIZE.test(value)) return "size";
  if (property === "font-weight" && !WEIGHT.test(value)) return "weight";
  // The shorthand would need its size and weight picked apart to be checked.
  if (property === "font" && value !== "inherit") return "shorthand";
  return undefined;
}

describe("the type scale", () => {
  it("has the seven text styles and the large numeral", () => {
    expect(TOKENS).toEqual(["numeral", "display", "title", "question", "heading", "body", "small", "label"].map((t) => `--text-${t}`));
  });

  it("gives every rule in styles.css its text size and weight", () => {
    const off = rules.flatMap(({ selectors, declarations }) => {
      if (selectors.every((s) => DRAWN.test(s))) return [];
      return declarations
        .filter(([property, value]) => fault(property, value) && !(selectors[0] === ":root" && property === "font-size"))
        .map(([property, value]) => `${selectors.join(", ")} { ${property}: ${value} }`);
    });
    expect(off).toEqual([]);
  });

  it("is not bypassed by a size or weight set in the JavaScript or the page", () => {
    const files = fs.readdirSync(path.join(root, "src"), { recursive: true })
      .map((f) => path.posix.join("src", String(f).split(path.sep).join("/")))
      .filter((f) => f.endsWith(".js") && !f.startsWith("src/vendor/"));
    const off = [...files, "index.html"].flatMap((file) => read(file).split("\n").flatMap((line, i) => {
      // A music sign is scaled to the words it sits among.
      const set = line.replace("font-size:${+(SIGN_EM * size).toFixed(3)}em", "")
        .match(/font-(size|weight)\s*:|\bfont(Size|Weight)\b|\.style\.font\b|[;"'\s]font\s*:\s*[\d.]/);
      return set ? [`${file}:${i + 1} ${set[0]}`] : [];
    }));
    expect(off).toEqual([]);
  });
});
