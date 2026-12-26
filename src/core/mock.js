/* core/mock.js - mock papers: one grade's written theory under exam conditions.
 *
 * BLUEPRINT holds each grade's exam as the qualification specification sets
 * it out: the sections in order with their titles and marks, the time
 * allowed, and the result bands. Paper building, marking, timing and banding
 * all read it.
 *
 * Grades 6 to 8 are examined another way from Grades 1 to 5: see writtenPaper. In
 * a paper for Grades 1 to 5, a section has one place per MARKS_PER_PLACE of its marks. A question with several
 * things to write on the staff fills a place, with part marks (staff-credit.js). Any
 * other is worth one mark, and a place takes as many as fill it, in turn from all the
 * section's objectives of that kind, so that one slip on a quick question costs one
 * mark. If too few of them suit the paper, those that do share the place's marks. The
 * two kinds of place alternate where the section has both. Turns go round the topics,
 * and where the syllabus allows, a section has enough topics that none need be asked
 * more than MOST_ALIKE times, sharing the extract's if its own are too few. No question
 * prints what another asks for, and none tests what another has, for as long as the
 * generators can manage it (see ledger). Music in context is a set of questions on one printed extract. A section can name a `set` too, an objective
 * whose questions come several to one melody: it takes the section's first place,
 * with a mark for each, and the rest of the section goes to its other objectives.
 * Enrichment families, which a grade's level does not count, are left out.
 *
 * A topic (see TOPICS) belongs to one place on a paper: the extract's parts
 * claim theirs first, and a section draws only on objectives whose topic
 * neither the extract nor another section has. A section left with too few
 * topics shares the extract's (see sharedTopics). Within its own section a
 * topic may be asked more than once, never with the same question.
 *
 * Each question is worth its share of its section's real marks, and an
 * extract's parts share its worth equally. The total is out of the grade's
 * `total`, rounded to a whole mark, and banded.
 *
 * A paper is a pure function of the content, the grade and a seed: the same
 * seed rebuilds the same paper, so a mock can be resumed after a reload,
 * reviewed later, or sat again. Nothing here touches the SRS: a mock's
 * answers are kept apart from practice (see core/state.js recordMock).
 *
 * A response is { earned, picks }: the raw marks earned, and what was given
 * for each part (one entry, or one per extract part), null where left blank.
 * A staff answer's response also keeps the staff itself, as `staff`, so the
 * answer can be opened again in the editor, and looked back on once marked.
 *
 * Default export: the module's API object.
 */
import session from "./session.js";
import manifest from "./curriculum-manifest.js";
import rngApi from "./rng.js";
import fingerprint from "./fingerprint.js";
import notation from "../notation.js";
import staffCredit from "../staff-credit.js";

const EXTRACT = "extract";
// Every section's marks are a multiple of this.
const MARKS_PER_PLACE = 5;
// How many one-mark questions on one topic a section with enough topics asks.
const MOST_ALIKE = 3;

// Result bands from the marks that Distinction, Merit and Pass start at, highest first:
// each runs up to the mark below the next band up.
const bandsFrom = (total, distinction, merit, pass) => Object.freeze(/** @type {[string, number][]} */ ([["Distinction", distinction], ["Merit", merit], ["Pass", pass], ["Below Pass", 0]])
  .map(([name, min], i, list) => Object.freeze({ name, min, max: i ? list[i - 1][1] - 1 : total })));
const BANDS = bandsFrom(75, 65, 60, 50);

const section = (id, title, marks) => Object.freeze({ id, title, marks, set: "" });

// Transcribed from the qualification specification: section titles (p. 26),
// marks per section and result bands (p. 25), time allowed (p. 10).
const LOWER = Object.freeze({
  minutes: 90,
  total: 75,
  bands: BANDS,
  sections: Object.freeze([
    section("rhythm", "Rhythm", 15),
    section("notation", "Pitch and transposition", 15),
    section("keys", "Keys and scales", 15),
    section("intervals", "Intervals", 10),
    section("harmony", "Tonic triads", 10),
    section("terminology", "Terms and signs", 5),
    section(EXTRACT, "Music in context", 5),
  ]),
});
const UPPER = Object.freeze({
  minutes: 120,
  total: 75,
  bands: BANDS,
  sections: Object.freeze([
    section("rhythm", "Rhythm", 10),
    section("notation", "Pitch and transposition", 10),
    section("keys", "Keys and scales", 15),
    section("intervals", "Intervals", 10),
    section("harmony", "Triads and chords", 10),
    section("terminology", "Terms, signs and instruments", 10),
    section(EXTRACT, "Music in context", 10),
  ]),
});
const GRADE_5 = Object.freeze({ ...UPPER, sections: Object.freeze(UPPER.sections.map((s) =>
  (s.id === "harmony" ? Object.freeze({ ...s, set: "harmony.cadence.chords-for-melody" }) : s))) });

// Grades 6 to 8, from the same specification: the five questions (pp. 14-15), their marks and
// the result bands (p. 25), and the time allowed (p. 11). A question to write names the skill
// it sets in `write`, once for each entry of `shares`, the marks they are worth. One on scores
// says in `scores` which kind it prints.
const writing = (id, title, write, ...shares) => Object.freeze({ id, title, marks: shares.reduce((a, b) => a + b, 0), write, shares: Object.freeze(shares) });
const SMALL = "small";
const FULL = "full";
const written = (...questions) => Object.freeze({
  minutes: 180,
  total: 100,
  bands: bandsFrom(100, 90, 80, 66),
  isWritten: true,
  sections: Object.freeze([
    ...questions,
    Object.freeze({ id: "small-score", title: "Reading a small score", marks: 25, scores: SMALL }),
    Object.freeze({ id: "full-score", title: "Reading a full score", marks: 25, scores: FULL }),
  ]),
});
const BLUEPRINT = Object.freeze({
  1: LOWER, 2: LOWER, 3: LOWER, 4: UPPER, 5: GRADE_5,
  // The bass in the exam is about four bars long, which takes two of the app's passages.
  6: written(
    writing("figured-bass", "Chords above a figured bass", "harmony.four-part.passage", 8, 7),
    writing("harmonise", "Chords for a melody", "harmony.melody.whole", 15),
    writing("compose", "Composing a melody", "harmony.compose.whole", 20),
  ),
  7: written(
    writing("figures", "Figuring a bass", "harmony.writing.figures", 15),
    writing("decorate", "Decorating a melody", "harmony.writing.decoration", 15),
    writing("compose", "Continuing a solo", "harmony.writing.solo", 20),
  ),
  8: written(
    writing("trio", "Trio sonata", "harmony.writing.trio", 15),
    writing("keyboard", "Keyboard piece", "harmony.writing.keyboard", 15),
    writing("compose", "Continuing a melody", "harmony.compose.twelve", 20),
  ),
});

// What Grades 6 to 8 ask about beside the scores: the skills that the exam tests with
// questions on music, by the kind of score they go with and then by topic. A paper takes them
// from its own grade and those below it, down to Grade 6.
const SCORE_TOPICS = Object.freeze({
  [SMALL]: {
    ornament: ["terminology.ornaments.realise"],
    decoration: ["harmony.non-chord-notes"],
    chord: ["harmony.chord.function-inversion.g6", "harmony.dominant-seventh.identify", "harmony.supertonic-seventh.identify",
      "harmony.chromatic-chords.g7", "harmony.secondary-sevenths",
      "harmony.augmented-sixths", "harmony.secondary-dominants", "harmony.extended-dominants"],
    cadence: ["harmony.cadence.identify.g6", "harmony.cadence.six-four"],
    "tune-device": ["harmony.tune-devices.g6", "harmony.tune-devices.g7"],
    respelling: ["harmony.triad-respelling"],
  },
  [FULL]: {
    term: ["terminology.terms.g6", "terminology.terms.g7", "terminology.terms.g8"],
    direction: ["terminology.directions.g6", "terminology.directions.g7", "terminology.directions.g8"],
    "instrument-name": ["terminology.instrument-names.g6", "terminology.instrument-names.g7", "terminology.instrument-names.g8"],
    "note-name": ["terminology.note-names"],
    "passage-feature": ["harmony.passage-features.g6", "harmony.passage-features.g7"],
    modulation: ["harmony.modulation.principles", "harmony.modulation.unrelated"],
  },
});
// Steps towards what the writing questions ask for whole.
const PRACTICE_ONLY = Object.freeze([
  "harmony.figured-bass.positions", "harmony.figured-bass.in-key", "harmony.dominant-seventh.positions", "harmony.figured-bass.suspensions", "harmony.figured-bass.g7",
  "harmony.four-part.faults", "harmony.four-part.chord", "harmony.four-part.join",
  "harmony.melody.missing-chord", "harmony.melody.cadence", "harmony.melody.phrase",
  "harmony.compose.continuation", "harmony.compose.answer", "harmony.compose.modulation",
]);
const FIRST_WRITTEN = 6;
// How many scores each question on scores prints, and what each part of one is worth.
const SCORES_EACH = 2;
const SCORE_PART_MARKS = 2;

// Section question families and extract part kinds that put the same
// question to the candidate, grouped by topic. A family not listed is a
// topic of its own; a part kind not listed asks about the extract alone.
const TOPICS = Object.freeze({
  key: {
    parts: ["key"],
    families: ["keys.signature.g1", "keys.signature.major.g2", "keys.signature.minor.g2", "keys.signature.major.g3",
      "keys.signature.minor.g3", "keys.signature.g4", "keys.identify.g5"],
  },
  "time-signature": {
    parts: ["time"],
    families: ["rhythm.time-signature.simple.g1", "rhythm.time-signature.simple.g2", "rhythm.metre.simple-compound",
      "rhythm.metre.simple-compound.g4", "rhythm.metre.irregular"],
  },
  "note-name": {
    parts: ["name"],
    families: ["notation.note.read", "notation.accidentals.read", "notation.ledger-lines.read.g2",
      "notation.ledger-lines.read.g3", "notation.clef.alto", "notation.clefs.four"],
  },
  degree: {
    parts: ["degree"],
    families: ["keys.degree-number.g1", "keys.degree-number.g2", "keys.degree-number.g3", "keys.scale-degree.names"],
  },
  interval: {
    parts: ["marked"],
    families: ["intervals.number.g1", "intervals.number.g2", "intervals.quality.identify.g3",
      "intervals.quality.identify.g4", "intervals.quality.g5", "intervals.compound"],
  },
  term: {
    parts: ["tempo", "dynamic"],
    families: ["terminology.terms.g1", "terminology.terms.g2", "terminology.terms.g3", "terminology.terms.g4", "terminology.terms.g5"],
  },
  sign: {
    parts: ["articulation", "hairpin"],
    families: ["terminology.signs.g1", "terminology.signs.g2", "terminology.signs.g4", "terminology.signs.g5"],
  },
  "note-value": {
    parts: ["worth"],
    families: ["rhythm.note-values.g1", "rhythm.note-values.g2", "rhythm.note-values.demisemiquaver",
      "rhythm.note-values.breve", "rhythm.note-values.double-dotted"],
  },
  ornament: { parts: ["ornament"], families: ["terminology.ornaments.sound"] },
  cadence: { parts: ["cadence"], families: ["harmony.cadence.identify"] },
  "cadence-chords": { parts: [], families: ["harmony.cadence.choose-chords", "harmony.cadence.chords-for-melody"] },
  "clef-rewrite": {
    parts: ["same-sound", "octave"],
    families: ["notation.rewrite.same-pitch.g2", "notation.rewrite.clef.g4", "notation.rewrite.clef.g5", "notation.clefs.octave-rewrite"],
  },
  barlines: { parts: [], families: ["rhythm.barlines.g3", "rhythm.upbeat.barlines.g3"] },
  "whole-bar-rest": { parts: [], families: ["rhythm.whole-bar-rest.construct.g1", "rhythm.whole-bar-rest.g1"] },
  instrument: {
    parts: ["instrument"],
    families: ["terminology.instruments.passage", "terminology.instruments.percussion", "terminology.instruments-voices"],
  },
});
const CONTEXT_PARTS = Object.freeze(["curve", "value", "values", "highest", "lowest", "rhythm", "hand",
  "count-pitch", "interval-count", "phrase", "repeat", "halves", "scaled-rhythm"]);

const topicByFamily = new Map();
const topicByPart = new Map();
Object.entries(TOPICS).forEach(([topic, t]) => {
  t.families.forEach((id) => topicByFamily.set(id, topic));
  t.parts.forEach((kind) => topicByPart.set(kind, topic));
});
Object.values(SCORE_TOPICS).forEach((topics) => Object.entries(topics).forEach(([topic, families]) => {
  families.forEach((id) => topicByFamily.set(id, topic));
}));

/** The topic a section question family asks about. */
const topicOf = (familyId) => topicByFamily.get(familyId) || familyId;
/** The topic an extract part kind shares with a section, or null. */
const partTopic = (kind) => topicByPart.get(kind) || null;

const ON_STAFF = "(written on the staff)";
// Draws from one objective in search of a question that suits the paper.
const QUESTION_DRAWS = 40;
// Draws in search of a score of the kind wanted, which at some grades is not the usual one.
const SCORE_DRAWS = 200;
// The fewest things to write that share out a place's marks, and the fewest one-mark
// questions, which a place takes even if they repeat something.
const FEWEST_PARTS = 2;
const FEWEST_QUICK = 2;

const isExtractUnit = (unit) => unit.scheduledObjectiveId.startsWith("analysis.extract.");
const isScoreUnit = (unit) => unit.scheduledObjectiveId.startsWith("analysis.score.");
const unitTopic = (unit) => topicOf(unit.scheduledObjectiveId);

const unitsByContent = new WeakMap();
function gradeUnits(content, grade) {
  if (!unitsByContent.has(content)) unitsByContent.set(content, new Map());
  const byGrade = unitsByContent.get(content);
  if (!byGrade.has(grade)) {
    byGrade.set(grade, session.scheduleUnits(session.quizableTopics(content).filter((t) => t.grade === grade))
      .filter((u) => u.scheduledObjectiveId && !manifest.isEnrichment(u.scheduledObjectiveId)));
  }
  return byGrade.get(grade);
}

/** Grades with a blueprint and questions on printed music, which are the grades a mock paper covers. */
function grades(content) {
  return content.grades.map((g) => g.grade)
    .filter((g) => BLUEPRINT[g] && gradeUnits(content, g).some(BLUEPRINT[g].isWritten ? isScoreUnit : isExtractUnit));
}

/** How many answers a question takes, each on a screen of its own. */
const partCount = (q) => (q.extract ? q.extract.parts.length : 1);

function marksOf(q) {
  return q.buildTask && staffCredit.inParts(q.buildTask) ? MARKS_PER_PLACE : partCount(q);
}

/** The answer as plain text for each part of a question, in part order. */
function answersOf(q) {
  if (q.extract) return q.extract.parts.map((p) => p.answer);
  if (q.buildTask) return [q.buildTask.answerText || ON_STAFF];
  return [q.answer];
}

function claimedBy(q) {
  return new Set(q.extract.parts.map((p) => partTopic(p.kind)).filter(Boolean));
}

// The first of a section's units for each free topic, in the section's order.
function freeUnits(units, used) {
  const seen = new Set();
  return units.filter((u) => {
    const t = unitTopic(u);
    if (used.has(t) || seen.has(t)) return false;
    seen.add(t);
    return true;
  });
}

/** A question as a paper asks it, without the start that practice gives the learner. */
function asExamined(q) {
  const { unaided, ...task } = q.buildTask || {};
  if (!unaided) return q;
  const { columns, ...words } = unaided;
  return { ...q, ...words, buildTask: { ...task, columns, label: words.a11yText } };
}

// Whether a unit's questions are worth one mark. Those of one objective are all of a kind,
// so one of them tells.
const oneMarkUnits = new WeakMap();
function asksOneMark(unit) {
  if (!oneMarkUnits.has(unit)) {
    oneMarkUnits.set(unit, marksOf(asExamined(unit.questions.forObjective(unit.scheduledObjectiveId, rngApi.create(1)))) === 1);
  }
  return oneMarkUnits.get(unit);
}

// The extract's topics a section asks on as well: none if it has enough of its
// own. One place holds either a question in parts or one-mark questions, so only the
// topics of the second count there.
function sharedTopics(pool, claimed) {
  const quickOnly = pool.marks === MARKS_PER_PLACE;
  const topics = [...new Set(pool.units.filter((u) => !quickOnly || asksOneMark(u)).map(unitTopic))];
  const shareable = topics.filter((t) => claimed.has(t));
  const wanted = Math.ceil(pool.marks / MOST_ALIKE);
  return shareable.slice(0, Math.max(0, wanted - (topics.length - shareable.length)));
}

// A section's units with the marks they share. A set is a pool of its own, and no other
// question in its section is on its topic.
function poolsOf(section, units) {
  if (!section.set) return [{ ...section, units }];
  const setTopic = topicOf(section.set);
  return [{ ...section, marks: MARKS_PER_PLACE, units: units.filter((u) => u.scheduledObjectiveId === section.set) },
    { ...section, marks: section.marks - MARKS_PER_PLACE, units: units.filter((u) => unitTopic(u) !== setTopic) }];
}

// A section's units in the order they take its places: one per free topic,
// staff and choice alternating, then the free topics' other units.
function rotation(units, taken) {
  const firsts = session.spread(freeUnits(units, taken));
  return firsts.concat(units.filter((u) => !taken.has(unitTopic(u)) && !firsts.includes(u)));
}

/**
 * What a question tests, as its generator names it in meta.about, or else its
 * wording and answer.
 */
const subjectsOf = (q) => q.meta.about || [`${notation.plainText(q.prompt, true)}|${q.answer}`];

const KEY_NAME = /[A-G][♯♭]? (?:major|minor)\b/g;

const lettersOf = (notes) => notes.filter((n) => n.letter).map((n) => n.letter + n.accidental).join(" ");
const turnsOf = (chord) => chord.map((_, i) => chord.slice(i).concat(chord.slice(0, i)));

// The printed notes a question names, each as its place on its clef. A stave
// with a note left unnamed says nothing about which is which.
function notesNamed(staves, words) {
  const names = new Set(words.split(/[^\p{L}♯♭𝄪𝄫]+/u));
  return staves.flatMap(({ clef, notes }) => {
    const places = notes.filter((n) => n.letter).map((n) => notation.placeName(n, clef));
    return places.every((place) => names.has(place.split(" ")[0])) ? places : [];
  });
}

// What the paper keeps of a question: what it tests, the key whose sharps or
// flats have to be written (meta.needs), what it shows in full or in part
// (meta.partlyShows, which only spoils a question that needs it), and the
// rows of notes it prints or, for a staff question, asks for. A row can be
// written up or down, and a chord read in any inversion.
function entryOf(q) {
  const task = q.buildTask;
  const parts = q.extract ? q.extract.parts : [q];
  const words = [q.prompt, ...parts.flatMap((p) => [p.prompt, p.answer])].map((x) => notation.plainText(x, true)).join(" ");
  const voices = notation.staffSpecs(q.prompt).flatMap((spec) => spec.staves || [spec]).flatMap((stave) =>
    notation.voicesOf(stave).map((columns) => ({ clef: stave.clef, signature: !!stave.keySignature, columns, notes: columns.flat() })));
  const given = task ? [{ clef: task.clef, notes: (task.columns || []).filter((_, i) => !(task.editableCols || []).includes(i)).flat() }] : [];
  const signature = voices.some((v) => v.signature) || !!(task && task.keySignature);
  const target = task && Array.isArray(task.target) && task.target.length > 1 ? task.target : [];
  return {
    onStaff: !!task,
    about: subjectsOf(q),
    needs: q.meta.needs || [],
    partlyShows: q.meta.partlyShows || [],
    shows: [...(q.meta.shows || []), ...(signature && words.match(KEY_NAME) || []), ...notesNamed(voices.concat(given), words)],
    rows: (task ? [target, target.slice().reverse()]
      : voices.flatMap(({ notes, columns }) => [notes, ...columns.filter((col) => col.length > 1).flatMap(turnsOf)])).map(lettersOf).filter(Boolean),
  };
}

// `units` with `asked` put last, after any others on its topic, so that the topic
// asked longest ago comes first.
function lastInTurn(units, asked) {
  const topic = unitTopic(asked);
  const onTopic = units.filter((u) => u !== asked && unitTopic(u) === topic);
  return units.filter((u) => unitTopic(u) !== topic).concat(onTopic, asked);
}

const overlap = (a, b) => a.some((x) => b.includes(x));

// Whether one of two questions prints what the other asks for. A candidate can
// move between them, so the order they come in makes no difference.
const shownIn = (a, b) => overlap(a.about, b.shows) || overlap(a.needs, b.shows.concat(b.partlyShows));
const givesAway = (a, b) => shownIn(a, b) || shownIn(b, a)
  || (a.onStaff !== b.onStaff && (overlap(a.about, b.about) || overlap(a.rows, b.rows)));

// Keeps a paper's questions from testing one thing twice, and from giving each
// other away. It works on entries (see entryOf).
function ledger() {
  const asked = [];
  return {
    add(entry) { asked.push(entry); },
    /** How many questions this one repeats, 0 for one that suits the paper, or Infinity if it gives an answer away. */
    fault(entry) {
      if (asked.some((other) => givesAway(entry, other))) return Infinity;
      return asked.filter((other) => overlap(entry.about, other.about)).length;
    },
  };
}

// Asks for new questions that suit a paper, keeping count of those it has given in `paperLedger`.
// The function it returns takes { most, suits, draws, sigOf }: the most fault to put up with, which
// questions will do at all, how many to draw in search of one, and what makes two the same.
function asker(rng, paperLedger, seen, toEntry = (q, _unit) => entryOf(q)) {
  // The least fault each objective could manage when last asked. A paper only
  // fills up, so there is no use in drawing longer for a better one.
  const leastFault = new Map();
  // A new question from the first of `from` that has one suiting the paper, or
  // failing that the least unsuitable found, if its fault is no more than `most`. Null
  // when there is none.
  return (from, { most = Infinity, suits = null, draws = QUESTION_DRAWS, sigOf = session.wording } = {}) => {
    let best = null;
    for (const unit of from) {
      const least = leastFault.get(unit) || 0;
      let found = null;
      for (let n = 0; n < draws && !(found && found.fault <= least); n++) {
        const [drawn] = session.assemble([unit], 1, rng, new Set(seen), sigOf);
        if (!drawn) break;
        if (suits && !suits(drawn.q)) continue;
        const pick = { ...drawn, sig: sigOf(drawn.q), q: asExamined(drawn.q) };
        const task = pick.q.buildTask;
        if (task && !staffCredit.isWriting(task) && staffCredit.inParts(task) && staffCredit.parts(task) < FEWEST_PARTS) continue;
        const entry = toEntry(pick.q, unit);
        const fault = paperLedger.fault(entry);
        if (!found || fault < found.fault) found = { unit, pick, entry, fault };
      }
      if (!found) continue;
      leastFault.set(unit, found.fault);
      if (!best || found.fault < best.fault) best = found;
      if (!best.fault) break;
    }
    if (!best || best.fault > most) return null;
    seen.add(best.pick.sig);
    paperLedger.add(best.entry);
    return best;
  };
}

const itemFrom = (unit, pick, sectionId, marks = marksOf(pick.q)) => ({
  topic: pick.topic,
  q: pick.q,
  objectiveId: unit.scheduledObjectiveId,
  objectiveTitle: unit.scheduledObjective.title,
  section: sectionId,
  marks,
});

/**
 * A paper for Grades 6 to 8: three questions to write, then two on scores. Each of those
 * prints SCORES_EACH scores, whose parts are worth SCORE_PART_MARKS each, and makes up its marks with
 * one-mark questions from SCORE_TOPICS, taking the topics in turn and the grade's own skills
 * first. Null when the scores can't be read.
 */
function writtenPaper(content, grade, seed) {
  const plan = BLUEPRINT[grade];
  const rng = rngApi.create(seed);
  const unitsAt = (g) => gradeUnits(content, g);
  const scoreUnit = unitsAt(grade).find(isScoreUnit);
  if (!scoreUnit) return null;
  // Most of these questions don't list what they test. Two on one topic with the same answer test the same thing,
  // and two that read the same seem to.
  const ask = asker(rng, ledger(), new Set(), (q, unit) => {
    const entry = entryOf(q);
    return q.extract || q.buildTask ? entry : { ...entry, about: entry.about.concat(`${unitTopic(unit)}: ${q.answer}`, q.prompt) };
  });

  const write = ({ id, write: skill, shares }) => {
    const unit = unitsAt(grade).find((u) => u.scheduledObjectiveId === skill);
    return shares.map((marks) => {
      const found = unit && ask([unit]);
      return found && { ...itemFrom(unit, found.pick, id, marks), value: marks };
    });
  };
  const readScores = ({ id, scores }) => Array.from({ length: SCORES_EACH }, () => {
    const found = ask([scoreUnit], { suits: (q) => (q.meta.kind === "orchestra") === (scores === FULL), draws: SCORE_DRAWS, sigOf: session.qSig });
    const item = found && itemFrom(scoreUnit, found.pick, id);
    return item && { ...item, value: item.marks * SCORE_PART_MARKS };
  });
  const quickOnes = ({ id, scores, marks }, spent) => {
    const families = Object.values(SCORE_TOPICS[scores]).flat();
    const own = Array.from({ length: grade - FIRST_WRITTEN + 1 }, (_, k) => grade - k)
      .flatMap((g) => rng.shuffle(unitsAt(g).filter((u) => families.includes(u.scheduledObjectiveId))));
    let order = rotation(own, new Set());
    const items = [];
    while (items.length < marks - spent) {
      const found = ask(order);
      if (!found) break;
      items.push(itemFrom(found.unit, found.pick, id));
      order = lastInTurn(order, found.unit);
    }
    return items.map((item) => ({ ...item, value: (marks - spent) / items.length }));
  };

  const long = plan.sections.map((s) => (s.write ? write(s) : readScores(s)));
  if (!long.flat().every(Boolean)) return null;
  const items = plan.sections.flatMap((s, k) => (s.write ? long[k] : long[k].concat(quickOnes(s, long[k].reduce((n, { value }) => n + value, 0)))));
  return { grade, seed: rng.seed, items };
}

/**
 * The paper for `grade` and `seed`, or null when the grade has no blueprint
 * or no printed music to ask about. `value` is what an item is worth in real marks.
 * @returns {{ grade: number, seed: number, items: Array<{ topic, q, objectiveId: string,
 *   objectiveTitle: string, section: string, marks: number, value: number }> } | null}
 */
function paper(content, grade, seed) {
  const plan = BLUEPRINT[grade];
  if (plan && plan.isWritten) return writtenPaper(content, grade, seed);
  const units = plan ? gradeUnits(content, grade) : [];
  const extractUnit = units.find(isExtractUnit);
  if (!extractUnit) return null;
  const rng = rngApi.create(seed);
  const seen = new Set();
  const [extract] = session.assemble([extractUnit], 1, rng, seen, session.wording);
  if (!extract) return null;
  const paperLedger = ledger();
  paperLedger.add(entryOf(extract.q));
  const claimed = claimedBy(extract.q);
  const taken = new Set(claimed);
  const sections = plan.sections.filter((s) => s.id !== EXTRACT)
    .flatMap((s) => poolsOf(s, rng.shuffle(units.filter((u) => !isExtractUnit(u) && u.scheduledObjective.strand === s.id)))).map((pool) => {
    sharedTopics(pool, claimed).forEach((t) => taken.delete(t));
    const order = rotation(pool.units, taken);
    order.forEach((u) => taken.add(unitTopic(u)));
    const quick = order.filter(asksOneMark);
    const inParts = order.filter((u) => !asksOneMark(u));
    // A question in parts goes first, so it would always take a lone place.
    const quickFirst = pool.marks === MARKS_PER_PLACE && rng.int(1, order.length) <= quick.length;
    return { pool, quick, inParts, quickFirst, places: [] };
  });
  const ask = asker(rng, paperLedger, seen);
  // Takes a section's next place, questions in parts and one-mark questions by turns, or
  // returns false once every objective in it has run out. A place for one-mark questions
  // is left empty. In a section that has them, no objective is asked in parts twice.
  const takePlace = (sec) => {
    const quickTurn = sec.places.length % 2 === (sec.quickFirst ? 0 : 1);
    while (sec.inParts.length && !(quickTurn && sec.quick.length)) {
      const unit = sec.inParts.shift();
      const found = ask([unit]);
      if (!found) continue;
      if (!sec.quick.length) sec.inParts.push(unit);
      sec.places.push([itemFrom(unit, found.pick, sec.pool.id)]);
      return true;
    }
    if (!sec.quick.length) return false;
    sec.places.push([]);
    return true;
  };
  let short = 0;
  sections.forEach((sec) => {
    for (let k = 0; k < sec.pool.marks / MARKS_PER_PLACE; k++) if (!takePlace(sec)) short++;
  });
  // A generator can run out of distinct questions, so a section may still
  // fall short of its places. Each spare place then goes to the section whose
  // places are worth most, keeping the paper's length.
  while (short > 0) {
    const open = sections.filter((sec) => sec.quick.length || sec.inParts.length);
    if (!open.length) break;
    const best = open.reduce((a, b) => (b.pool.marks / b.places.length > a.pool.marks / a.places.length ? b : a));
    if (takePlace(best)) short--;
  }
  // Every question in parts is known by now, so the one-mark questions can avoid
  // printing the answer to any of them.
  sections.forEach((sec) => {
    let quick = sec.quick;
    sec.places.filter((place) => !place.length).forEach((place) => {
      while (place.length < MARKS_PER_PLACE) {
        const found = ask(quick, { most: place.length < FEWEST_QUICK ? Infinity : 0 });
        if (!found) break;
        place.push(itemFrom(found.unit, found.pick, sec.pool.id));
        quick = lastInTurn(quick, found.unit);
      }
    });
  });
  // A section's places share its marks equally, and so do the questions of a place.
  const items = sections.flatMap(({ pool, places }) => {
    const filled = places.filter((place) => place.length);
    return filled.flatMap((place) => place.map((it) => ({ ...it, value: pool.marks / filled.length / place.length })));
  });
  return { grade, seed: rng.seed, items: items.concat({ ...itemFrom(extractUnit, extract, EXTRACT), value: sectionOf(plan, EXTRACT).marks }) };
}

/** A grade's blueprint; a grade without one is read as Grades 1-3. */
const planOf = (grade) => BLUEPRINT[grade] || LOWER;

/** The marks a paper of `grade` is out of. */
const totalOf = (grade) => planOf(grade).total;

const sectionOf = (plan, id) => plan.sections.find((x) => x.id === id);

/** The specification title of a section of `grade`'s paper, or "". */
function sectionTitle(grade, id) {
  const s = sectionOf(planOf(grade), id);
  return s ? s.title : "";
}

/** The band a whole-mark total for `grade` falls in. */
function bandOf(grade, total) {
  const bands = planOf(grade).bands;
  return bands.find((b) => total >= b.min) || bands[bands.length - 1];
}

/** Real marks earned by an item carrying { value, marks, earned }. */
const worth = (it) => (it.marks ? it.value * it.earned / it.marks : 0);

/**
 * Real marks by section, in blueprint order, and the banded total, from
 * items carrying { section, value, marks, earned }: a stored record's, or
 * a paper's with the marks earned.
 */
function tally(grade, items) {
  const sections = planOf(grade).sections.map((s) => ({
    section: s.id,
    title: s.title,
    marks: s.marks,
    earned: items.filter((it) => it.section === s.id).reduce((n, it) => n + worth(it), 0),
  }));
  const earned = Math.round(sections.reduce((n, s) => n + s.earned, 0));
  return { earned, marks: totalOf(grade), band: bandOf(grade, earned).name, sections };
}

const isRight = (pick, answer) => pick != null && pick === answer;

/**
 * The response to a chosen-answer `item` given `picks`, one per part with
 * null for a blank, or null when every part is blank.
 */
function respond(item, picks) {
  if (picks.every((x) => x == null)) return null;
  const answers = answersOf(item.q);
  return { picks, earned: picks.filter((x, k) => isRight(x, answers[k])).length };
}

/**
 * The response to a staff answer to `item`: `credit` is the share of it that is right, from
 * 0 to 1, and earns the nearest whole mark, but full marks only when all of it is right.
 * `staff` is the editor's snapshot of it.
 */
const respondStaff = (item, credit, staff) => ({
  picks: [ON_STAFF], earned: credit === 1 ? item.marks : Math.min(item.marks - 1, Math.round(item.marks * credit)), staff,
});

/**
 * Whether each part of a stored item { picks, answers, earned, marks } was
 * answered right. A one-part item is right when it earned its marks, since a
 * staff answer's pick is not its answer.
 */
function partsRight(it) {
  return it.answers.length === 1 ? [it.earned >= it.marks] : it.answers.map((a, k) => isRight(it.picks[k], a));
}

const questionsOf = (p) => p.items.map((item) => item.q);

/** The stored record of a finished attempt (see core/storage.js normalizeMock). */
function record(p, responses, attempt) {
  const items = p.items.map((item, i) => {
    const answers = answersOf(item.q);
    const r = responses[i];
    return Object.assign({
      objectiveId: item.objectiveId,
      topicId: item.topic.id,
      section: item.section,
      value: item.value,
      marks: item.marks,
      earned: r ? r.earned : 0,
      picks: r ? r.picks : answers.map(() => null),
      answers,
    }, r && r.staff && { staff: r.staff });
  });
  const total = tally(p.grade, items);
  return {
    seed: p.seed,
    grade: p.grade,
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    limitMin: attempt.limitMin,
    timedOut: !!attempt.timedOut,
    earned: total.earned,
    marks: total.marks,
    questions: fingerprint.of(questionsOf(p)),
    items,
  };
}

/** The paper's mark out of its grade's total, its band, and the real marks by section. */
function score(p, responses) {
  return tally(p.grade, record(p, responses, {}).items);
}

/** True for a record marked section by section out of its grade's total. */
const isBanded = (rec) => rec.marks === totalOf(rec.grade) && rec.items.some((it) => it.section);

/**
 * True when rebuilding a stored attempt from its seed gives the same questions.
 * A record without a fingerprint is compared by its objectives and answers.
 */
function matches(p, rec) {
  if (!p) return false;
  return fingerprint.agrees(questionsOf(p), rec.questions, () => p.items.length === rec.items.length && p.items.every((item, i) =>
    item.objectiveId === rec.items[i].objectiveId
    && answersOf(item.q).join("\n") === rec.items[i].answers.join("\n")));
}

/**
 * The paper as screens, one per question and one per extract part, in
 * order: { item, part, parts }, `parts` being 1 outside an extract.
 */
function screens(p) {
  return p.items.flatMap((item, i) => {
    const parts = partCount(item.q);
    return Array.from({ length: parts }, (_, part) => ({ item: i, part, parts }));
  });
}

/** True when the screen's part has an answer in `responses`. */
function answered(screen, responses) {
  const r = responses[screen.item];
  return !!r && r.picks[screen.part] != null;
}

const api = {
  BLUEPRINT, MOST_ALIKE, TOPICS, SCORE_TOPICS, PRACTICE_ONLY, CONTEXT_PARTS, EXTRACT, totalOf,
  grades, paper, questionsOf, planOf, sectionTitle, answersOf, marksOf, topicOf, partTopic, bandOf, worth, tally, respond, respondStaff,
  partsRight, score, record, isBanded, matches, screens, answered,
};

export default api;
