import { describe, it, expect, vi, afterEach } from "vitest";
import M from "../src/music.js";
import auralHelpers from "../src/content/aural/helpers.js";
import exam from "../src/content/aural/exam.js";
import features from "../src/content/aural/generators/features.js";

const { content, rng } = globalThis.MTT;

afterEach(() => vi.restoreAllMocks());

// Every tonality explanation names the home note and the mode it claims.
const CLAIM = /comes to rest on <b>([^<]+)<\/b>.*what makes the key (major|minor)/;

function played(play) {
  const spy = vi.spyOn(auralHelpers.auralAudio(), "events").mockImplementation(() => {});
  play();
  const events = spy.mock.calls[0][0];
  spy.mockRestore();
  return events;
}

// What is wrong with a claim about the key of generated music, given what sounds.
function faults(explanation, play) {
  const [, home, mode] = CLAIM.exec(explanation);
  const tonic = M.pitchClass(home.replace("♭", "b").replace("♯", "#"));
  const events = played(play);
  const lastOnset = Math.max(...events.map((e) => e.at));
  const ending = events.filter((e) => e.at === lastOnset).flatMap((e) => e.notes);
  const degrees = new Set(events.flatMap((e) => e.notes).map((n) => (n - tonic + 120) % 12));
  const out = [];
  if (Math.min(...ending) % 12 !== tonic) out.push("ends away from home");
  if (!degrees.has(mode === "minor" ? 3 : 4)) out.push("never sounds the 3rd");
  if (/closing chords/.test(explanation) && !events.some((e) => e.notes.length > 1)) out.push("names chords in music without any");
  return out;
}

// Checks each question that states a key, returning how many did.
function check(questions) {
  let claims = 0;
  for (const { q, audio, from } of questions) {
    if (!/what makes the key/.test(q.explanation || "") || q.meta.stimulus.source === "excerpt") continue;
    claims += 1;
    expect(faults(q.explanation, audio || q.audio), `${from}: ${q.explanation}`).toEqual([]);
  }
  return claims;
}

describe("a generated piece said to be in a key ends there, with its mode heard", () => {
  it("in every aural objective", () => {
    const drawn = content.auralGrades.flatMap((g) => g.topics).filter((t) => t.questions)
      .flatMap((t) => t.questions.objectives.flatMap(({ id }) => Array.from({ length: 60 }, (_, i) =>
        ({ from: `${id} ${i}`, q: t.questions.forObjective(id, rng.create(`key-${id}-${i}`)) }))));
    expect(check(drawn)).toBeGreaterThan(100);
  });

  it("in every grade's aural test", () => {
    const drawn = exam.grades().flatMap((grade) => Array.from({ length: 60 }, (_, i) => exam.build(grade, `key-${grade}-${i}`))
      .flatMap((built) => built.tests.flatMap((t) => t.parts.flatMap((p) => p.items.map((q) => ({ from: `Grade ${grade} ${t.id}`, q, audio: p.audio }))))));
    expect(check(drawn)).toBeGreaterThan(30);
  });

  it.each(features.FEATURES.filter((f) => f !== "tonality" && f !== "style"))("beside a question on %s", (feature) => {
    const r = rng.create(`key-beside-${feature}`);
    const drawn = Array.from({ length: 300 }, () => features.piece(r, 7, [feature, "tonality"], ["2/4", "3/4", "4/4"]))
      .map((p) => ({ from: feature, q: features.ask(r, p, "tonality"), audio: features.pieceAudio(p) }));
    expect(check(drawn)).toBeGreaterThan(40);
  });
});
