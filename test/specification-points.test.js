// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// A specification point counts as covered only if a learner is asked about it. A point
// that is all some objective cites is what that objective's questions are on. One cited
// only beside others could be claimed by questions that are all on the others, so it
// needs a sign here of a question that is on it.
import { describe, expect, it } from "vitest";
import { families } from "./question-families.js";

const { content, rng, curriculum, notation: N } = globalThis.MTT;
const { MANIFEST, SPECIFICATION } = curriculum;
const LAST_WRITTEN_GRADE = 5;
const DRAWS = 300;

const text = (q) => N.plainText([q.prompt, q.answer, q.explanation, ...(q.choices || [])].join(" "));
const says = (pattern) => (q) => pattern.test(text(q));
const notesOf = (q) => N.staffSpecs(q.prompt).flatMap((spec) => N.voicesOf(spec).flat(2));
const shows = (test) => (q) => notesOf(q).some(test);
const inSkill = (start) => (q, id) => id.startsWith(start);
const clefsOf = (q) => N.staffSpecs(q.prompt).map((spec) => spec.clef);
const form = (name) => (q) => q.meta.examForm === name;

// Each takes a question and its objective's id.
const SIGNS = {
  "1.1/note-values": says(/last as long as/),
  "1.1/rests": shows((n) => n.rest),
  "1.1/ties": says(/tied notes together/),
  "1.1/single-dots": says(/dotted/),
  "1.2/simple-time-signatures": inSkill("rhythm.time-signature"),
  "1.2/bar-lines": inSkill("rhythm.barlines"),
  "1.2/grouping": inSkill("rhythm.beaming"),
  "1.3/stave-and-clefs": (q) => clefsOf(q).includes("bass"),
  "1.3/note-names": inSkill("notation.note.read"),
  "2.1/grouping": inSkill("rhythm.beaming"),
  "2.1/triplets": says(/triplet/),
  "2.1/triplets-with-rests": (q, id) => id === "rhythm.tuplet.construct.triplet" && /"rest":true/.test(JSON.stringify(q.buildTask)),
  "3.1/compound-time-signatures": says(/compound/),
  "3.1/grouping": inSkill("rhythm.beaming"),
  "3.1/demisemiquavers": says(/demisemiquaver/),
  "3.1/triplet-demisemiquavers": says(/triplet .*demisemiquavers fill/),
  "3.3/key-signatures": inSkill("keys.signature"),
  "3.3/relative-keys": form("relative-key"),
  "4.1/all-simple-and-compound-metres": says(/9\/16/),
  "4.1/grouping": inSkill("rhythm.beaming"),
  "4.1/breve": says(/breve(?! rest)/),
  "4.1/breve-rest": shows((n) => n.rest && n.duration === "breve"),
  "4.1/double-dots": says(/double-dotted (?!\w+ rest)/),
  "4.1/double-dotted-rests": shows((n) => n.rest && n.dots === 2),
  "4.2/same-pitch-different-clefs": says(/same pitch/),
  "4.2/octave-transposition-alto": says(/octave (higher|lower)/),
  "4.2/double-accidentals": says(/𝄪|𝄫|double (sharp|flat)/u),
  "4.2/enharmonic-equivalents": says(/enharmonic/i),
  "4.3/key-signatures": inSkill("keys.signature"),
  "4.3/relative-keys": form("relative-key"),
  "4.4/primary-triads": inSkill("harmony.primary-triads.construct"),
  "4.4/primary-chords": inSkill("harmony.primary-triads.function"),
  "4.5/instrument-clefs": says(/clef is music for|normally reads the/),
  "4.5/percussion-pitch": says(/(in)?definite/),
  "5.1/irregular-time-signatures": says(/7\/4/),
  "5.1/grouping": inSkill("rhythm.beaming"),
  "5.2/tenor-clef": (q) => clefsOf(q).includes("tenor"),
  "5.2/four-clefs": inSkill("notation.clefs.four"),
  "5.2/octave-transposition-any-clef": inSkill("notation.clefs.octave-rewrite"),
  "5.3/relative-keys": form("relative-key"),
  "5.4/cadence-chord-choice": inSkill("harmony.cadence.choose-chords"),
  "5.4/cadences": inSkill("harmony.cadence.identify"),
  "5.5/voices-and-instruments": says(/Which of these voices/),
  "5.5/instrument-clefs-and-sound": says(/How is the sound of/),
};
const points = Object.entries(SPECIFICATION).filter(([item]) => Number(item[0]) <= LAST_WRITTEN_GRADE)
  .flatMap(([item, names]) => names.map((name) => `${item}/${name}`));
const alone = new Set(MANIFEST.filter((entry) => entry.sourceReferences.length === 1).map((entry) => entry.sourceReferences[0]));
const byId = new Map(families(content.grades).map((family) => [family.id, family]));

describe("Grades 1-5 specification points", () => {
  const shared = points.filter((ref) => !alone.has(ref));

  it("have a sign wherever no objective is on that point alone", () => {
    expect(Object.keys(SIGNS).sort()).toEqual([...shared].sort());
  });

  it.each(shared)("%s is asked about", (ref) => {
    const ids = MANIFEST.filter((entry) => entry.sourceReferences.includes(ref)).flatMap((entry) => entry.implementations.map((x) => x.objectiveId));
    const r = rng.create(`point-${ref}`);
    const asked = ids.some((id) => {
      for (let i = 0; i < DRAWS; i++) if (SIGNS[ref](byId.get(id).topic.questions.forObjective(id, r), id)) return true;
      return false;
    });
    expect(asked, `no question in ${ids.join(", ")}`).toBe(true);
  });
});
