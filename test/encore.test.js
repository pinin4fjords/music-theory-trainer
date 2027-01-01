// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// The piece a session ends on has what the card says it has.
import { describe, it, expect } from "vitest";
import encore from "../src/core/encore.js";
import terminology from "../src/content/generators/terminology.js";
import termsData from "../src/content/data/terms.js";
import excerptsApi from "../src/content/aural/excerpts.js";

const { content, session, rng, topics: topicsApi } = globalThis.MTT;
const excerpts = excerptsApi.matching("metre");
const asked = (curriculum, grade, seed) => session
  .build({ content, settings: { grade }, curriculum, srsMap: {}, rng: rng.create(seed), now: 0, length: 10 })
  .map(({ q }) => ({ q, correct: true }));
const choose = (list, seed = "encore") => encore.choose({ session: list, excerpts, rng: rng.create(seed) });
const question = (objectiveId, answer, meta = {}) => ({ q: { prompt: "", answer, meta: { objectiveId, ...meta } }, correct: true });
const cadence = (type) => question("harmony.cadence.identify", type, { practised: { cadence: type } });
const term = (t) => question("terminology.terms.g1", t.meaning, { practised: terminology.practisedTerm(t) });

const termNames = (word) => termsData.TERMS.map((t) => terminology.practisedTerm(t).term.names.map((n) => n.replace(/\.$/, ""))).find((n) => n[0] === word);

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
  [/^a passage marked (.+)$/, (ex, word) => ex.marks.texts.some(([at, text]) => at === 0 && termNames(word).includes(text.toLowerCase().replace(/\.$/, "")))],
];

describe("the encore", () => {
  const sessions = ["written", "aural"].flatMap((curriculum) => content.grades.map((g) => [curriculum, g.grade]));
  it.each(sessions)("is true of its piece after a %s Grade %i session", (curriculum, grade) => {
    const pieces = Array.from({ length: 12 }, (_, i) => choose(asked(curriculum, grade, `s${i}`), `e${i}`)).filter(Boolean);
    // A session can be all names and signs, which no piece can be chosen for.
    expect(pieces.length).toBeGreaterThanOrEqual(9);
    for (const chosen of pieces) {
      const claim = CLAIMS.find(([re]) => re.test(chosen.passage));
      expect(claim, chosen.passage).toBeTruthy();
      expect(claim[1](chosen.excerpt, ...claim[0].exec(chosen.passage).slice(1)), `${chosen.passage}: ${chosen.excerpt.id}`).toBe(true);
    }
  });

  it("is the same for the same session and seed", () => {
    expect(choose(asked("written", 3, "x"))).toEqual(choose(asked("written", 3, "x")));
  });

  it("prefers a skill that was answered correctly", () => {
    const right = cadence("plagal");
    const wrong = { ...cadence("imperfect"), correct: false };
    for (let i = 0; i < 20; i++) expect(choose([wrong, right], `p${i}`).practised).toContain("plagal");
    expect(choose([wrong]).practised).toContain("imperfect");
  });

  it("passes over every excerpt of a piece the session used", () => {
    const list = [cadence("plagal")];
    const { excerpt } = choose(list);
    for (const meta of [{ excerpt: excerpt.id }, { stimulus: { excerptId: excerpt.id } }]) {
      for (let i = 0; i < 30; i++) expect(choose([...list, question("notation.note.read", "G", meta)], `u${i}`)?.excerpt.work).not.toBe(excerpt.work);
    }
  });

  it("is left out when nothing practised can be heard in a piece", () => {
    expect(choose([question("notation.note.read", "G"), { q: { prompt: "", answer: "" }, correct: true }])).toBeNull();
    expect(encore.choose({ session: asked("written", 1, "x"), excerpts: [], rng: rng.create(1) })).toBeNull();
  });

  it("claims a key only when the question named it", () => {
    const meta = { key: "D", mode: "major" };
    expect(choose([question("harmony.figured-bass.suspensions", "7-6", meta)])).toBeNull();
    expect(choose([question("keys.signature.major.g2", "D major", meta)]).passage).toBe("a passage in D major");
  });

  it.each(termsData.TERMS.map((t) => [t.term, t]))("says nothing of %s that the term does not mean", (_name, t) => {
    const chosen = choose([term(t)]);
    if (!chosen) return;
    if (t.effect) expect(chosen.passage).not.toContain("marked");
    else {
      expect(["tempo", "expression"]).toContain(t.cat);
      expect(chosen.listen).toContain(t.meaning);
    }
  });

  it("plays a speed only from music headed with that speed alone", () => {
    const adagio = termsData.TERMS.find((t) => t.term === "Adagio");
    for (let i = 0; i < 40; i++) expect(choose([term(adagio)], `a${i}`).excerpt.tempo.bpm).toBeLessThan(76);
  });

  it("asks a learner to count only beats slow enough to count", () => {
    for (const metre of ["3/4", "6/8"]) for (let i = 0; i < 60; i++) {
      const { tempo, beatUnit } = choose([question("aural-rhythm.metre.identify.g3", "3", { practised: { metre } })], `m${i}`).excerpt;
      expect(tempo.bpm / beatUnit).toBeLessThanOrEqual(160);
    }
  });

  // A reworded or new listening question that records nothing would lose its encore unseen.
  it("knows what every kind of listening question it covers practised", () => {
    const units = session.scheduleUnits(topicsApi.list(content, { curriculum: "aural" }))
      .filter((u) => /^aural-(rhythm\.(metre|pulse|clap-metre)|features\.(dynamics|articulation|tempo|tonality|texture)|harmony\.cadence\.)/.test(u.scheduledObjectiveId));
    expect(units.length).toBeGreaterThan(20);
    for (const u of units) {
      const r = rng.create(u.scheduledObjectiveId);
      for (let i = 0; i < 20; i++) {
        const { practised } = u.questions.forObjective(u.scheduledObjectiveId, r).meta;
        const [[fact, value]] = Object.entries(practised || { none: "" });
        expect(encore.FACTS[fact]?.[value] || value === "steady", `${u.scheduledObjectiveId} ${fact} ${value}`).toBeTruthy();
      }
    }
  });
});
