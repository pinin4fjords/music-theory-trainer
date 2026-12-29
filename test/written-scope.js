// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Samples every written generator and checks its questions against the scope table
// for its grade. Split between test files by grade, as the samples take minutes.
import { describe, expect, it } from "vitest";
import questionScope from "../src/core/question-scope.js";
import RM from "../src/rhythm-model.js";
import { families, isOwnForm } from "./question-families.js";

const { clefsOf, keyOf, metreOf, pitchesUsed, stavesOf } = questionScope;

const { content, curriculum: { WRITTEN_SCOPE }, rng, music } = globalThis.MTT;
const WRITTEN_SAMPLES = 450;

/** Every written objective of these grades, with its grade. */
export const writtenFamilies = (grades) => content.grades.filter((group) => grades.includes(group.grade))
  .flatMap((group) => families([group]).map((family) => ({ ...family, grade: group.grade })));

const samplesOf = new Map();
function writtenSamples(family) {
  if (!samplesOf.has(family.id)) {
    const r = rng.create(`written-scope-${family.id}`);
    samplesOf.set(family.id, Array.from({ length: WRITTEN_SAMPLES }, () => family.topic.questions.forObjective(family.id, r)));
  }
  return samplesOf.get(family.id);
}

// Drills that range over a whole scope list (or the part of it new at their
// grade): each must draw every entry, so the drill follows the table.
const WHOLE_SCOPE_DRILLS = [
  ["keys.signature.g1", "majorKeys"],
  ["keys.degree-number.g1", "majorKeys"],
  ["harmony.tonic-triad.construct.g1", "majorKeys"],
  ["harmony.tonic-triad.identify.g1", "majorKeys"],
  ["intervals.number.g1", "majorKeys"],
  ["rhythm.time-signature.simple.g1", "timeSignatures"],
  ["rhythm.whole-bar-rest.construct.g1", "timeSignatures"],
  ["notation.note.read", "clefs"],
  ["notation.note.construct", "clefs"],
  ["notation.rewrite.same-pitch.g2", "clefs"],
  ["keys.signature.major.g2", "majorKeys"],
  ["keys.signature.minor.g2", "minorKeys"],
  ["intervals.number.g2", "majorKeys"],
  ["intervals.number.g2", "minorKeys"],
  ["harmony.tonic-triad.construct.g2", "majorKeys"],
  ["harmony.tonic-triad.construct.g2", "minorKeys"],
  ["keys.degree-number.g2", "majorKeys"],
  ["keys.degree-number.g2", "minorKeys"],
  ["harmony.tonic-triad.identify.g2", "majorKeys"],
  ["harmony.tonic-triad.identify.g2", "minorKeys"],
  ["rhythm.time-signature.simple.g2", "timeSignatures"],
  ["keys.signature.major.g3", "majorKeys"],
  ["keys.signature.minor.g3", "minorKeys"],
  ["keys.scale.construct.minor.g3", "minorKeys"],
  ["keys.minor-scale.melodic-descending", "minorKeys"],
  ["keys.minor-scale.forms", "minorKeys"],
  ["intervals.quality.identify.g3", "majorKeys"],
  ["intervals.quality.identify.g3", "minorKeys"],
  ["keys.degree-number.g3", "majorKeys"],
  ["keys.degree-number.g3", "minorKeys"],
  ["harmony.tonic-triad.identify.g3", "majorKeys"],
  ["harmony.tonic-triad.identify.g3", "minorKeys"],
  ["harmony.tonic-triad.construct.g3", "majorKeys"],
  ["harmony.tonic-triad.construct.g3", "minorKeys"],
  ["rhythm.metre.simple-compound", "timeSignatures"],
  ["rhythm.upbeat.barlines.g3", "timeSignatures"],
  ["rhythm.upbeat.complete.g3", "timeSignatures"],
  ["keys.signature.g4", "majorKeys"],
  ["keys.signature.g4", "minorKeys"],
  ["keys.scale-degree.names", "majorKeys"],
  ["keys.scale-degree.names", "minorKeys"],
  ["harmony.primary-triads.function", "majorKeys"],
  ["harmony.primary-triads.function", "minorKeys"],
  ["rhythm.metre.simple-compound.g4", "timeSignatures"],
  ["notation.clef.alto", "clefs", "added"],
  ["keys.identify.g5", "majorKeys"],
  ["keys.identify.g5", "minorKeys"],
  ["harmony.dominant-seventh.construct", "majorKeys"],
  ["harmony.chord.function-inversion", "majorKeys"],
  ["harmony.chord.function-inversion", "minorKeys"],
  ["terminology.ornaments.sign", "majorKeys"],
  ["terminology.ornaments.sign", "minorKeys"],
  ["rhythm.metre.irregular", "timeSignatures", "added"],
  ["notation.clefs.four", "clefs"],
  ["harmony.dominant-seventh.positions", "majorKeys"],
  ["harmony.dominant-seventh.positions", "minorKeys"],
  ["harmony.dominant-seventh.identify", "majorKeys"],
  ["harmony.dominant-seventh.identify", "minorKeys"],
  ["harmony.supertonic-seventh.identify", "majorKeys"],
  ["harmony.supertonic-seventh.identify", "minorKeys"],
  ["harmony.non-chord-notes", "majorKeys"],
  ["harmony.non-chord-notes", "minorKeys"],
  ["harmony.chord.function-inversion.g6", "majorKeys"],
  ["harmony.chord.function-inversion.g6", "minorKeys"],
  ["harmony.figured-bass.in-key", "majorKeys"],
  ["harmony.figured-bass.in-key", "minorKeys"],
  ["harmony.cadence.identify.g6", "majorKeys"],
  ["harmony.cadence.identify.g6", "minorKeys"],
  ["harmony.cadence.six-four", "majorKeys"],
  ["harmony.cadence.six-four", "minorKeys"],
  ["harmony.figured-bass.g7", "majorKeys"],
  ["harmony.figured-bass.g7", "minorKeys"],
  ["harmony.chromatic-chords.g7", "majorKeys"],
  ["harmony.chromatic-chords.g7", "minorKeys"],
  ["harmony.secondary-sevenths", "majorKeys"],
  ["harmony.augmented-sixths", "majorKeys"],
  ["harmony.augmented-sixths", "minorKeys"],
  ["harmony.secondary-dominants", "majorKeys"],
  ["analysis.extract.g1", "majorKeys"],
  ["analysis.extract.g1", "clefs"],
  ["analysis.extract.g3", "minorKeys"],
  ["analysis.extract.g4", "clefs"],
  ["analysis.extract.g5", "majorKeys"],
  ["analysis.extract.g5", "clefs"],
];

const gradeOfId = new Map(writtenFamilies(content.grades.map(({ grade }) => grade)).map(({ id, grade }) => [id, grade]));
function gradeOf(id) {
  if (!gradeOfId.has(id)) throw new Error(`No written objective ${id}`);
  return gradeOfId.get(id);
}

function drawn(q, fact) {
  if (fact === "timeSignatures") return [metreOf(q)].filter(Boolean);
  if (fact === "clefs") return clefsOf(q);
  const keyed = keyOf(q);
  return keyed && `${keyed.mode}Keys` === fact ? [keyed.key] : [];
}

export function testWrittenScope(grades) {
  const written = writtenFamilies(grades);

  describe("written generators keep to their grade's scope", () => {
    it.each(written.map((family) => [family.id, family]))("%s", (id, family) => {
      const scope = WRITTEN_SCOPE[family.grade];
      const signatures = new Set([
        ...scope.majorKeys.map((key) => music.keySignature(key, "major").count),
        ...scope.minorKeys.map((key) => music.keySignature(key, "minor").count),
      ]);
      writtenSamples(family).forEach((q) => {
        const keyed = keyOf(q);
        if (keyed) expect(scope[`${keyed.mode}Keys`], `${keyed.key} ${keyed.mode}`).toContain(keyed.key);
        const metre = metreOf(q);
        if (metre) expect(scope.timeSignatures).toContain(metre);
        clefsOf(q).forEach((clef) => expect(scope.clefs).toContain(clef));
        (q.extract ? [q, ...q.extract.parts] : [q]).flatMap((part) => [...pitchesUsed(part), ...pitchesUsed({ prompt: part.explanation || "" })])
          .forEach((pitch) => { if (!scope.pitches.includes(pitch)) expect.fail(`${pitch} is outside Grade ${family.grade}`); });
        stavesOf(q).forEach((staff) => {
          if (staff.timeSignature) expect(scope.timeSignatures).toContain(RM.metreOfSign(staff.timeSignature));
          if (staff.keySignature) expect(signatures.has(staff.keySignature.count), `signature ${staff.keySignature.count}`).toBe(true);
        });
      });
    });
  });

  describe("whole-scope drills draw all of their grade's scope", () => {
    it.each(WHOLE_SCOPE_DRILLS.filter(([id]) => grades.includes(gradeOf(id))).map(([id, fact, part]) => [id, fact, part || "all"]))("%s draws %s (%s)", (id, fact, part) => {
      const family = written.find((candidate) => candidate.id === id);
      const scope = WRITTEN_SCOPE[family.grade];
      const seen = new Set(writtenSamples(family).filter((q) => part === "all" || isOwnForm(q)).flatMap((q) => drawn(q, fact)));
      expect(seen).toEqual(new Set(part === "added" ? scope.added[fact] : scope[fact]));
    });
  });

  describe("the staff editor", () => {
    const building = written.filter((family) => family.taskKind === "construct" || family.taskKind === "transcribe");
    it.each(building.map((family) => [family.id, family]))("can move back to every note %s starts with", (id, family) => {
      writtenSamples(family).filter((q) => q.buildTask && q.buildTask.range).forEach(({ buildTask: { range, columns } }) => {
        columns.flat().filter((n) => n.letter).map((n) => music.spelledToMidi({ ...n, accidental: 0 })).forEach((midi) => {
          expect(midi).toBeGreaterThanOrEqual(range.minMidi);
          expect(midi).toBeLessThanOrEqual(range.maxMidi);
        });
      });
    });
  });
}
