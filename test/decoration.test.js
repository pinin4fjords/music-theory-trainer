import { describe, it, expect } from "vitest";
import decoration from "../src/content/generators/decoration.js";
import RM from "../src/rhythm-model.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, music: M } = globalThis.MTT;
const midi = M.spelledToMidi;
const r = rng.create("decoration");

const drawn = Array.from({ length: 1200 }, () => {
  const q = decoration.decorationQuestion(r);
  const [spec] = staffSpecsIn(q.prompt);
  const [{ notes, barlines: [end], keySignature }, { notes: chords }] = spec.staves;
  const at = notes.findIndex((n) => n.mark);
  const [, tonic, mode] = q.prompt.match(/In <b>([A-G][♯♭]?) (major|minor)/);
  const key = tonic.replace("♯", "#").replace("♭", "b");
  const numerals = [1, 2, 3, 4, 5, 6, 7].map((degree) => M.triad(key, mode, degree));
  const triads = chords.map(([root]) => numerals.find(([n]) => M.spelledName(n) === M.spelledName(root)));
  const chordOf = (i) => triads[i <= end ? 0 : 1];
  const fits = (i) => chordOf(i).some((n) => M.spelledName(n) === M.spelledName(notes[i]));
  return { q, notes, chords, triads, end, at, mode, keySignature, fits };
});

// The decoration read from the notes alone.
function kindOf({ notes, end, at, keySignature }) {
  const [from, mark, to] = [notes[at - 1], notes[at], notes[at + 1]];
  const [into, away] = [M.diatonic(mark) - M.diatonic(from), M.diatonic(to) - M.diatonic(mark)];
  const [up, on] = [midi(mark) - midi(from), midi(to) - midi(mark)];
  const strong = at === end + 1;
  if (up === 0) return strong && away === -1 ? "suspension" : "?";
  if (on === 0) return strong ? "?" : "anticipation";
  if (midi(from) === midi(to)) return Math.abs(into) !== 1 || strong ? "?" : `${mark.accidental === M.keyAccidental(keySignature, mark.letter) ? "diatonic" : "chromatic"} auxiliary note`;
  if (Math.abs(up) <= 2 && Math.abs(on) <= 2 && up * on > 0) return `${strong ? "accented" : "unaccented"} passing note`;
  if (Math.abs(into) > 1 && Math.abs(away) === 1 && into * away < 0) return strong ? "appoggiatura" : "?";
  if (Math.abs(into) === 1 && Math.abs(away) > 1 && into * away < 0) return strong ? "?" : "changing note (échappée)";
  return "?";
}

const rhythmOf = ({ notes, end, at }) => notes.map((n, i) => `${n.duration}${".".repeat(n.dots)}${i === at ? "*" : ""}${i === end ? "|" : ""}`).join(" ");
const kindsBy = (list, keyFor) => list.reduce((map, d) => map.set(keyFor(d), (map.get(keyFor(d)) || new Set()).add(d.q.answer)), new Map());

describe("melodic decoration", () => {
  it("asks for every kind, in major and minor keys", () => {
    for (const mode of ["major", "minor"]) {
      const asked = new Set(drawn.filter((d) => d.mode === mode).map((d) => d.q.answer));
      expect([...asked].sort()).toEqual(decoration.KINDS.map((k) => k.name).sort());
    }
  });

  it("draws the kind it says, between notes of the chords", () => {
    for (const d of drawn) {
      expect(kindOf(d), d.q.a11yText).toBe(d.q.answer);
      d.notes.forEach((_, i) => expect(d.fits(i), d.q.a11yText).toBe(i !== d.at));
      const { bar } = RM.metre("2/4");
      for (const events of [d.notes.slice(0, d.end + 1), d.notes.slice(d.end + 1)]) expect(RM.totalTicks({ events })).toBe(bar);
    }
  });

  it("puts an unaccented note no more strongly than the note it leads to", () => {
    const strength = (at) => [RM.metre("2/4").bar, RM.TICKS_PER_CROTCHET].filter((unit) => at % unit === 0).length;
    for (const { q, notes, at } of drawn.filter((d) => d.at !== d.end + 1)) {
      const start = (i) => RM.totalTicks({ events: notes.slice(0, i) });
      expect(strength(start(at + 1)), q.a11yText).toBeGreaterThan(strength(start(at)));
    }
  });

  it("puts a note on the strong beat only where it clashes with the chord", () => {
    for (const { q, notes, triads, at } of drawn.filter((d) => d.at === d.end + 1)) {
      expect((M.diatonic(notes[at]) - M.diatonic(triads[1][0]) + 70) % 7, q.a11yText).not.toBe(5);
    }
  });

  it("can't be told from the rhythm, a tie or an accidental", () => {
    for (const [rhythm, kinds] of kindsBy(drawn, rhythmOf)) expect(kinds.size, rhythm).toBeGreaterThanOrEqual(3);
    expect(kindsBy(drawn.filter((d) => d.notes.some((n) => n.tieToNext)), () => "tied").get("tied").size).toBe(2);
    expect(drawn.some((d) => d.q.answer === "suspension" && !d.notes.some((n) => n.tieToNext))).toBe(true);
    const signed = drawn.filter((d) => d.notes[d.at].accidental !== M.keyAccidental(d.keySignature, d.notes[d.at].letter));
    expect([...kindsBy(signed, () => "signed").get("signed")].sort()).toEqual(["chromatic auxiliary note", "unaccented passing note"]);
    const share = signed.filter((d) => d.q.answer === "chromatic auxiliary note").length / signed.length;
    expect(share).toBeLessThan(0.75);
  });

  it("offers others that fall on the same beat", () => {
    const strong = (name) => decoration.KINDS.find((k) => k.name === name).strong;
    for (const { q } of drawn) expect(q.choices.filter((c) => strong(c) === strong(q.answer)).length).toBeGreaterThanOrEqual(3);
  });

  it("sets whole chords in root position, two notes or more to a hand, with no consecutive 5ths or octaves", () => {
    for (const { q, notes, chords, triads, end } of drawn) {
      const bars = [notes.slice(0, end + 1), notes.slice(end + 1)];
      triads.forEach((triad, i) => {
        const sounding = [...chords[i], ...bars[i]].map((n) => n.letter);
        expect(triad.every((n) => sounding.includes(n.letter)), q.a11yText).toBe(true);
      });
      chords.forEach((chord) => expect(chord.length, q.a11yText).toBeGreaterThan(1));
      expect(M.consecutives(...chords), q.a11yText).toEqual([]);
      expect(M.consecutives([...chords[0], bars[0].at(-1)], [...chords[1], bars[1][0]]), q.a11yText).toEqual([]);
    }
  });
});
