// The piece a session ends on has what the card says it has.
import { describe, it, expect } from "vitest";
import encore from "../src/core/encore.js";
import excerptsApi from "../src/content/aural/excerpts.js";

const { content, session, rng, notation: N } = globalThis.MTT;
const excerpts = excerptsApi.matching("metre");
const asked = (curriculum, grade, seed) => session
  .build({ content, settings: { grade }, curriculum, srsMap: {}, rng: rng.create(seed), now: 0, length: 10 })
  .map(({ q }) => ({ q, correct: true }));
const choose = (list, seed = "encore") => encore.choose({ session: list, excerpts, rng: rng.create(seed) });
const question = (objectiveId, answer, meta = {}) => ({ q: { prompt: "", answer, meta: { objectiveId, ...meta } }, correct: true });

// Reads what the card says about the piece back against the piece itself.
const CLAIMS = [
  [/^a passage in (\d\/\d)$/, (ex, sig) => ex.facts.metre === sig],
  [/^a passage in ([A-G][♭♯]?) (major|minor)$/, (ex, key, mode) => ex.facts.key.key === key.replace("♭", "b").replace("♯", "#") && ex.facts.key.mode === mode],
  [/^a passage in a (major|minor) key$/, (ex, mode) => ex.facts.tonality === mode],
  [/^a passage with an? (\w+) cadence$/, (ex, type) => ex.facts.cadence.type === type],
  [/^a passage with a (cresc|dim)/, (ex, change) => ex.facts.dynamics.change === change],
  [/^a passage that changes suddenly$/, (ex) => ex.facts.dynamics.change === "sudden"],
  [/^a (loud|quiet) passage$/, (ex, level) => ex.facts.dynamics.level === { loud: "f", quiet: "p" }[level] && !ex.facts.dynamics.change],
  [/^a (legato|staccato) passage$/, (ex, how) => ex.facts.articulation === how],
  [/^a passage that (slows down|speeds up)$/, (ex, how) => ex.facts.tempoChange.change === { "slows down": "rit", "speeds up": "accel" }[how]],
  [/^(a single melodic line|a passage in two independent lines|a melody with accompaniment)$/, (ex, how) => how.includes({ single: "single", twoLines: "two", accompanied: "accompaniment" }[ex.facts.texture])],
  [/^a (Baroque|Classical|Romantic) passage$/, (ex, name) => ex.facts.period.name === name],
  [/^a passage of twentieth-century music$/, (ex) => ex.facts.period.name === "Twentieth century"],
  [/^a passage marked (.+)$/, (ex, word) => ex.marks.texts.some(([at, text]) => at === 0 && text.toLowerCase().replace(/\.$/, "") === word)],
];

describe("the encore", () => {
  const sessions = ["written", "aural"].flatMap((curriculum) => content.grades.map((g) => [curriculum, g.grade]));
  it.each(sessions)("is true of its piece after a %s Grade %i session", (curriculum, grade) => {
    for (let i = 0; i < 12; i++) {
      const chosen = choose(asked(curriculum, grade, `s${i}`), `e${i}`);
      const claim = CLAIMS.find(([re]) => re.test(chosen.passage));
      expect(claim, chosen.passage).toBeTruthy();
      expect(claim[1](chosen.excerpt, ...claim[0].exec(chosen.passage).slice(1)), `${chosen.passage}: ${chosen.excerpt.id}`).toBe(true);
    }
  });

  it("is the same for the same session and seed", () => {
    expect(choose(asked("written", 3, "x"))).toEqual(choose(asked("written", 3, "x")));
  });

  it("prefers a skill that was answered correctly", () => {
    const right = question("harmony.cadence.identify", "plagal");
    const wrong = { ...question("harmony.cadence.identify", "imperfect"), correct: false };
    for (let i = 0; i < 20; i++) expect(choose([wrong, right], `p${i}`).practised).toContain("plagal");
    expect(choose([wrong]).practised).toContain("imperfect");
  });

  it("passes over every excerpt of a piece the session used", () => {
    const list = [question("harmony.cadence.identify", "plagal")];
    const { excerpt } = choose(list);
    for (const meta of [{ excerpt: excerpt.id }, { stimulus: { excerptId: excerpt.id } }]) {
      for (let i = 0; i < 30; i++) expect(choose([...list, question("notation.note.read", "G", meta)], `u${i}`)?.excerpt.work).not.toBe(excerpt.work);
    }
  });

  it("is left out when nothing practised can be heard in a piece", () => {
    expect(choose([question("notation.note.read", "G"), question("terminology.terms.g6", "but", { about: ["ma", "but"] })])).toBeNull();
    expect(encore.choose({ session: asked("written", 1, "x"), excerpts: [], rng: rng.create(1) })).toBeNull();
  });

  it("matches a term's name and not its meaning", () => {
    const slow = excerpts.filter((ex) => ex.marks.texts.length).map((ex) => ({ ...ex, marks: { ...ex.marks, texts: [[0, "slow"]] } }));
    const list = [question("terminology.terms.g1", "slow", { about: ["lento", "slow"] })];
    expect(encore.choose({ session: list, excerpts: slow, rng: rng.create(1) })).toBeNull();
  });

  it("says plain text a screen reader can read", () => {
    const { practised, passage, listen } = choose(asked("aural", 5, "x"));
    for (const text of [practised, passage, listen]) expect(N.plainText(text)).not.toMatch(/undefined|[<>]/);
  });
});
