import { describe, expect, it } from "vitest";
import { families, plain } from "./choice-checks.js";
import { isOwnForm } from "./choice-checks.js";
import teach from "../src/core/teach.js";
import questionScope from "../src/core/question-scope.js";
import RM from "../src/rhythm-model.js";

const { clefsOf, keyOf, metreOf, pitchesUsed, stavesOf } = questionScope;

const { content, rng, music, notation } = globalThis.MTT;

function objectivesAt(grade) {
  const group = content.auralGrades.find((candidate) => candidate.grade === grade);
  return new Set(group.topics.flatMap((topic) => (topic.objectives || []).map((objective) => objective.id)));
}

const { EAR_TRAINING, LISTENING, WRITTEN_FACTS, WRITTEN_SCOPE } = globalThis.MTT.curriculum;
const SAMPLES = 150;

const normalise = (label) => plain(label).replace(/\s*\([^)]*\)/g, "").replace(/^modulates to the /, "");
const chordsIn = (label) => plain(label).split(" - ").map((part) => part.split(" ")[0].replace("°", "").toUpperCase());
const topicOf = new Map(families(content.auralGrades).map((family) => [family.id, family.topic]));

function samples(task) {
  const topic = topicOf.get(task.id);
  const r = rng.create(`listening-${task.id}`);
  return Array.from({ length: SAMPLES }, () => topic.questions.forObjective(task.id, r));
}

function sungLines(question) {
  const task = question.micTask;
  if (task.type === "multiEcho") return task.phrases.map((phrase) => phrase.targets.map((target) => target.midi));
  return [task.targets.map((target) => target.midi)];
}

// The key a sung question is in, read from the key chord its lead plays. A
// major key's sharps or flats count its fifths from C, the shorter way round.
const pcOf = (midi) => ((midi % 12) + 12) % 12;
function keyOfLead(question) {
  const [root, third] = question.lead.chord;
  const mode = third - root === 3 ? "minor" : "major";
  const tonic = pcOf(root);
  const fifths = ((mode === "minor" ? tonic + 3 : tonic) * 7) % 12;
  return { tonic, mode, accidentals: Math.min(fifths, 12 - fifths) };
}

describe("listening tasks match the practical specification", () => {
  it("lists every aural question family exactly once", () => {
    const tasks = [...LISTENING, ...EAR_TRAINING];
    const listed = tasks.map((task) => task.id);
    expect(new Set(listed).size).toBe(listed.length);
    content.auralGrades.forEach((group) => {
      expect(objectivesAt(group.grade)).toEqual(new Set(tasks.filter((task) => task.grade === group.grade).map((task) => task.id)));
    });
  });

  it("lets the singer choose the clef in every sight-singing task", () => {
    const sightSinging = LISTENING.filter((task) => task.id.includes(".sight-sing"));
    expect(sightSinging.map((task) => task.grade)).toEqual([4, 5, 6, 7, 8]);
    sightSinging.forEach((task) => expect(task.params.clefs, task.id).toEqual(["treble", "bass"]));
  });

  const withParams = [...LISTENING, ...EAR_TRAINING].filter((task) => Object.keys(task.params).length);

  it.each(withParams.map((task) => [task.id, task]))("%s keeps to its parameters", (id, task) => {
    const { params } = task;
    const questions = samples(task);
    if (params.phrases) questions.forEach((q) => expect(q.micTask.phrases).toHaveLength(params.phrases));
    if (params.notes) questions.forEach((q) => sungLines(q).forEach((line) => expect(line).toHaveLength(params.notes)));
    if (params.maxRange) {
      questions.forEach((q) => sungLines(q).forEach((line) =>
        expect(Math.max(...line) - Math.min(...line), line.join(" ")).toBeLessThanOrEqual(params.maxRange)));
    }
    if (params.clefs) questions.forEach(({ micTask: { reading } }) => {
      expect(reading.written.clefs).toEqual(params.clefs);
      params.clefs.forEach((clef) => {
        reading.clef = clef;
        expect(reading.staff()).toMatchObject({ clef, notes: reading.byClef[clef].notes });
      });
    });
    if (params.modes) {
      expect(new Set(questions.map((q) => keyOfLead(q).mode))).toEqual(new Set(params.modes));
    }
    if (params.maxAccidentals != null) {
      questions.forEach((q) => expect(keyOfLead(q).accidentals).toBeLessThanOrEqual(params.maxAccidentals));
    }
    if (params.startsOnTonic || params.endsOnTonic || params.maxInterval) questions.forEach((q) => {
      const { tonic } = keyOfLead(q);
      const lines = sungLines(q);
      if (params.startsOnTonic) expect(pcOf(lines[0][0])).toBe(tonic);
      if (params.endsOnTonic) expect(pcOf(lines[0][lines[0].length - 1])).toBe(tonic);
      if (params.maxInterval) {
        lines.forEach((line) => line.slice(1).forEach((note, i) => {
          const rise = note - line[i];
          const fourthToTonic = params.risingFourthToTonic && rise === 5 && pcOf(note) === tonic;
          if (!fourthToTonic) expect(Math.abs(rise), line.join(" ")).toBeLessThanOrEqual(params.maxInterval);
        }));
      }
    });
    if (params.metres) {
      expect(new Set(questions.map((q) => q.micTask.metre))).toEqual(new Set(params.metres));
    }
    if (params.answers) {
      const offered = new Set(questions.flatMap((q) => q.choices.map(normalise)));
      expect(offered).toEqual(new Set(params.answers.map(normalise)));
    }
    if (params.chords) {
      const allowed = new Set(params.chords.map((chord) => chord.toUpperCase()));
      questions.forEach((q) => q.choices.flatMap(chordsIn).forEach((chord) => expect(allowed.has(chord), chord).toBe(true)));
    }
  });
});

describe("current practical listening curriculum", () => {
  it("uses two echo phrases at Initial Grade and three at Grades 1 to 3", () => {
    const cases = [
      [0, "g0-aural-sing", 2],
      [1, "g1-aural-sing", 3],
      [2, "g2-aural-sing", 3],
      [3, "g3-aural-sing", 3],
    ];
    cases.forEach(([grade, topicId, count]) => {
      const topic = content.auralGrades.find((group) => group.grade === grade).topics
        .find((candidate) => candidate.id === topicId);
      const question = topic.questions(rng.create(`echo-count-${grade}`));
      expect(question.micTask.type).toBe("multiEcho");
      expect(question.micTask.phrases).toHaveLength(count);
      if (grade === 0) question.micTask.phrases.forEach((phrase) => expect(phrase.durationBeats).toBe(4));
    });
  });

  it("models the Initial Grade rhythm tasks without adding later-grade requirements", () => {
    const grade = content.auralGrades.find((group) => group.grade === 0);
    const pulse = grade.topics.find((topic) => topic.id === "g0-aural-pulse")
      .questions(rng.create("initial-pulse"));
    expect(pulse.micTask.gradeAccents).toBe(false);

    for (let seed = 0; seed < 20; seed++) {
      const clap = grade.topics.find((topic) => topic.id === "g0-aural-clap")
        .questions(rng.create(`initial-clap-${seed}`));
      expect([3, 4]).toContain(clap.micTask.beatsPerBar);
      expect(clap.micTask.bars).toBe(2);
    }
  });

  it("keeps the longer Grade 3 change task separate from musical-feature practice", () => {
    const grade = content.auralGrades.find((group) => group.grade === 3);
    const change = grade.topics.find((topic) => topic.id === "g3-aural-change");
    const features = grade.topics.find((topic) => topic.id === "g3-aural-features");
    expect(change.objectives.map((objective) => objective.id)).toEqual(["aural-pitch.change-type.g3"]);
    expect(features.objectives.every((objective) => objective.strand === "aural-features")).toBe(true);
  });

  it("includes clap-back practice in every Grade 7 metre, including compound time", () => {
    const topic = content.auralGrades.find((group) => group.grade === 7).topics
      .find((candidate) => candidate.id === "g7-aural-time");
    const metres = new Set();
    for (let seed = 0; seed < 100; seed++) {
      const question = topic.questions.forObjective(
        "aural-rhythm.clap-metre.perform.g7",
        rng.create(`grade-7-metre-${seed}`),
      );
      expect(question.micTask.type).toBe("clap");
      expect(question.micTask.bars).toBe(2);
      metres.add(question.micTask.metre);
    }
    expect([...metres].sort()).toEqual(["2/4", "3/4", "4/4", "6/8"]);
  });
});

const STAGES = [1, 2, 3, 4, 5, 6, 7, 8];
const WRITTEN_SAMPLES = 450;

const writtenFamilies = content.grades.flatMap((group) => families([group])
  .map((family) => ({ ...family, grade: group.grade })));

const samplesOf = new Map();
function writtenSamples(family) {
  if (!samplesOf.has(family.id)) {
    const r = rng.create(`written-scope-${family.id}`);
    samplesOf.set(family.id, Array.from({ length: WRITTEN_SAMPLES }, () => family.topic.questions.forObjective(family.id, r)));
  }
  return samplesOf.get(family.id);
}

describe("written scope table", () => {
  it("has every stage, each fact cumulative and free of repeats", () => {
    expect(Object.keys(WRITTEN_SCOPE).map(Number)).toEqual(STAGES);
    STAGES.forEach((stage) => WRITTEN_FACTS.forEach((fact) => {
      const list = WRITTEN_SCOPE[stage][fact];
      const before = stage > 1 ? WRITTEN_SCOPE[stage - 1][fact] : [];
      expect(new Set(list).size, `${fact} at ${stage}`).toBe(list.length);
      before.forEach((item) => expect(list, `${fact} at ${stage}`).toContain(item));
      expect(WRITTEN_SCOPE[stage].added[fact]).toEqual(list.filter((item) => !before.includes(item)));
    }));
  });

  it("names only keys the theory model can spell", () => {
    STAGES.forEach((stage) => {
      WRITTEN_SCOPE[stage].majorKeys.forEach((key) => expect(() => music.keySignature(key, "major")).not.toThrow());
      WRITTEN_SCOPE[stage].minorKeys.forEach((key) => expect(() => music.keySignature(key, "minor")).not.toThrow());
    });
  });

  it("names only intervals the theory model spells the same way", () => {
    const root = music.parseSpelled("C", 4);
    WRITTEN_SCOPE[5].intervals.forEach((name) => {
      const { number, quality } = music.parseIntervalName(name);
      const top = music.transpose(root, number, quality);
      expect(music.interval(root, top).name).toBe(name);
    });
  });

  // Read off the staves drawn in the specification's table of pitches.
  it("reads the notes the specification draws", () => {
    const reach = (stage) => Object.fromEntries(WRITTEN_SCOPE[stage].clefs.map((clef) => {
      const names = WRITTEN_SCOPE[stage].pitches.filter((p) => p.startsWith(clef)).map((p) => p.split(" ")[1]);
      const steps = names.map((name) => music.diatonic(music.spelled(name[0], 0, Number(name[1]))));
      expect(steps, `${clef} at ${stage}`).toEqual(steps.map((_, i) => steps[0] + i));
      return [clef, `${names[0]}-${names.at(-1)}`];
    }));
    expect(reach(1)).toEqual({ treble: "C4-G5", bass: "F2-D4" });
    expect(reach(2)).toEqual({ treble: "G3-D6", bass: "B1-F4" });
    expect(reach(3)).toEqual({ treble: "E3-F6", bass: "G1-A4" });
    expect(reach(4)).toEqual({ treble: "E3-F6", bass: "G1-A4", alto: "C3-E5" });
    expect(reach(5)).toEqual({ treble: "E3-F6", bass: "G1-A4", alto: "C3-G5", tenor: "A2-E5" });
  });

  it("is frozen", () => {
    expect(Object.isFrozen(WRITTEN_SCOPE)).toBe(true);
    STAGES.forEach((stage) => {
      expect(Object.isFrozen(WRITTEN_SCOPE[stage])).toBe(true);
      expect(Object.isFrozen(WRITTEN_SCOPE[stage].added)).toBe(true);
      WRITTEN_FACTS.forEach((fact) => expect(Object.isFrozen(WRITTEN_SCOPE[stage][fact])).toBe(true));
    });
  });
});

describe("written generators keep to their grade's scope", () => {
  it.each(writtenFamilies.map((family) => [family.id, family]))("%s", (id, family) => {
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

function drawn(q, fact) {
  if (fact === "timeSignatures") return [metreOf(q)].filter(Boolean);
  if (fact === "clefs") return clefsOf(q);
  const keyed = keyOf(q);
  return keyed && `${keyed.mode}Keys` === fact ? [keyed.key] : [];
}

describe("whole-scope drills draw all of their grade's scope", () => {
  it.each(WHOLE_SCOPE_DRILLS.map(([id, fact, part]) => [id, fact, part || "all"]))("%s draws %s (%s)", (id, fact, part) => {
    const family = writtenFamilies.find((candidate) => candidate.id === id);
    const scope = WRITTEN_SCOPE[family.grade];
    const seen = new Set(writtenSamples(family).filter((q) => part === "all" || isOwnForm(q)).flatMap((q) => drawn(q, fact)));
    expect(seen).toEqual(new Set(part === "added" ? scope.added[fact] : scope[fact]));
  });
});

describe("lessons keep to the notes their grade reads", () => {
  it.each(content.grades.map(({ grade }) => grade))("Grade %i", (grade) => {
    const examples = teach.chapters(content, grade).flatMap(({ steps }) => steps).flatMap(({ lesson, words }) => [...((lesson && lesson.examples) || []), ...(words || [])]);
    const drawn = examples.filter(({ spec }) => spec).flatMap(({ spec }) => pitchesUsed({ prompt: notation.staffHTML(spec) }));
    expect(drawn.filter((pitch) => !WRITTEN_SCOPE[grade].pitches.includes(pitch))).toEqual([]);
  });
});

describe("the staff editor", () => {
  const building = writtenFamilies.filter((family) => family.taskKind === "construct" || family.taskKind === "transcribe");
  it.each(building.map((family) => [family.id, family]))("can move back to every note %s starts with", (id, family) => {
    writtenSamples(family).filter((q) => q.buildTask && q.buildTask.range).forEach(({ buildTask: { range, columns } }) => {
      columns.flat().filter((n) => n.letter).map((n) => music.spelledToMidi({ ...n, accidental: 0 })).forEach((midi) => {
        expect(midi).toBeGreaterThanOrEqual(range.minMidi);
        expect(midi).toBeLessThanOrEqual(range.maxMidi);
      });
    });
  });
});

// Note reading covers every line and space its grade adds.
const NOTE_DRILLS = ["notation.note.read", "notation.note.construct", "notation.ledger-lines.read.g2", "notation.ledger-lines.construct.g2",
  "notation.ledger-lines.read.g3", "notation.ledger-lines.construct.g3", "notation.clef.alto", "notation.clefs.four"];
const NOTE_DRAWS = 2000;

describe("note-reading drills ask for every note their grade adds", () => {
  it.each(NOTE_DRILLS)("%s", (id) => {
    const { topic, grade } = writtenFamilies.find((family) => family.id === id);
    const r = rng.create(`notes-${id}`);
    const seen = new Set(Array.from({ length: NOTE_DRAWS }, () => topic.questions.forObjective(id, r)).filter(isOwnForm)
      .flatMap((q) => pitchesUsed(q.buildTask ? { prompt: "", buildTask: { ...q.buildTask, columns: [] } } : q)));
    expect(WRITTEN_SCOPE[grade].added.pitches.filter((pitch) => !seen.has(pitch))).toEqual([]);
  });
});
