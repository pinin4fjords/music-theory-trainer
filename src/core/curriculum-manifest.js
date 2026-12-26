/** core/curriculum-manifest.js - reads the syllabus (src/syllabus/) for the rest of the app.
 *
 * The tables hold data only: what the specification sets, and how the app's skills relate to
 * it. This works out what follows from them: what a grade keeps from the ones before and what it adds, what each skill is the first to teach, and which
 * skills build on which. Code reads the syllabus through here, never from the tables.
 *
 *   MANIFEST       each written objective (syllabus/objectives.js)
 *   WRITTEN_SCOPE  by stage, what written theory may draw on (syllabus/scope.js): the whole of each
 *                  list, with what the stage adds in `added`. The content generators read their pools from it
 *   TUPLET_VALUES, SEVENTHS  the note values of tuplets, and the 7th chords, that a stage sets
 *   FIRST_TAUGHT, CARRIES_ON, FORM_SKILLS, ENRICHMENT_FAMILIES  how skills relate (syllabus/skills.js)
 *   LISTENING, EAR_TRAINING  the listening skills (syllabus/listening.js)
 *
 * The types here are those of the tables, so that a misspelt value fails the type check.
 *
 * Default export: the module's API object.
 *
 * @typedef {1|2|3|4|5|6|7|8} Stage
 * @typedef {`${Stage}.${1|2|3|4|5}`} SpecificationItem
 * @typedef {"notation"|"rhythm"|"keys"|"intervals"|"harmony"|"terminology"|"analysis"} WrittenStrand
 * @typedef {"recognise"|"construct"|"calculate"|"transcribe"|"analyse"|"perform"|"describe"} TaskForm
 * @typedef {{ id: string, stage: Stage, sourceReferences: `${SpecificationItem}/${string}`[], strand: WrittenStrand,
 *   objective: string, requiredTaskForms: TaskForm[], prerequisiteIds?: string[], implementations: Record<string, TaskForm>,
 *   status: "implemented"|"partial"|"planned"|"open", lastReviewed?: string }} ObjectiveEntry
 *
 * @typedef {"C"|"D"|"E"|"F"|"G"|"A"|"B"} Letter
 * @typedef {`${Letter}${""|"b"|"#"}`} KeyName
 * @typedef {"treble"|"alto"|"tenor"|"bass"} Clef
 * @typedef {`${2|3|4|5|6|7|9|12}/${2|4|8|16}`} Metre
 * @typedef {{ clef: Clef, from: `${Letter}${number}`, to: `${Letter}${number}` }} PitchRange
 * @typedef {`${""|"dotted "|"double-dotted "}${"breve"|"semibreve"|"minim"|"crotchet"|"quaver"|"semiquaver"|"demisemiquaver"}`} NoteValue
 * @typedef {"2nd"|"3rd"|"4th"|"5th"|"6th"|"7th"|"octave"} IntervalNumber
 * @typedef {`${"perfect"|"major"|"minor"|"augmented"|"diminished"} ${IntervalNumber}`} IntervalName
 * @typedef {{ majorKeys?: KeyName[], minorKeys?: KeyName[], minorScaleForms?: ("harmonicMinor"|"melodicMinor")[],
 *   timeSignatures?: Metre[], metreTypes?: `${"simple"|"compound"} ${"duple"|"triple"|"quadruple"}`[], clefs?: Clef[],
 *   pitches?: PitchRange[], noteValues?: NoteValue[], rests?: `${NoteValue} rest`[],
 *   tuplets?: ("duplet"|"triplet"|"quintuplet"|"sextuplet")[], doubleAccidentals?: ("double sharp"|"double flat")[],
 *   intervalNumbers?: IntervalNumber[], intervals?: IntervalName[], compoundIntervals?: boolean,
 *   chords?: ("I"|"II"|"III"|"IV"|"V"|"VI"|"VII")[], inversions?: ("a"|"b"|"c")[],
 *   cadences?: ("perfect"|"plagal"|"imperfect"|"interrupted")[], cadenceKeys?: KeyName[], transposingKeys?: KeyName[] }} StageScope
 *
 * @typedef {{ triplet?: NoteValue[], duplet?: NoteValue[] }} TupletValues
 * @typedef {{ [Numeral in StageScope["chords"][number]]?: ("a"|"b"|"c"|"d")[] }} SeventhChords
 * @typedef {Exclude<keyof StageScope, "compoundIntervals">} WrittenFact
 * @typedef {{ [F in WrittenFact]?: "all"|"simple"|"compound"|StageScope[F] }} FirstTaught
 *
 * @typedef {`${0|Stage}/${"A"|"B"|"C"|"D"}`} AuralTest
 * @typedef {{ phrases?: number, notes?: number, maxRange?: number, metres?: Metre[], clefs?: Clef[], modes?: ("major"|"minor")[],
 *   maxAccidentals?: number, startsOnTonic?: boolean, endsOnTonic?: boolean, maxInterval?: number,
 *   risingFourthToTonic?: boolean, answers?: string[], chords?: string[] }} ListeningParams
 * @typedef {{ id: string, test: AuralTest, params?: ListeningParams }} ListeningEntry
 * @typedef {{ id: string, grade: Stage, answers: string[] }} EarTrainingEntry
 */
import M from "../music.js";
import objectives from "./objectives.js";
import SPECIFICATION_POINTS from "../syllabus/specification.js";
import OBJECTIVES from "../syllabus/objectives.js";
import scopeTables from "../syllabus/scope.js";
import skills from "../syllabus/skills.js";
import listeningSkills from "../syllabus/listening.js";

const REVIEW_DATE = "2026-12-19";

const SPECIFICATION = Object.freeze(SPECIFICATION_POINTS);
const TASK_FORMS = objectives.TASK_KINDS;

const MANIFEST = Object.freeze(OBJECTIVES.map((entry) => Object.freeze({
  ...entry,
  requiredTaskForms: Object.freeze(entry.requiredTaskForms),
  prerequisiteIds: Object.freeze(entry.prerequisiteIds || []),
  implementations: Object.freeze(Object.entries(entry.implementations).map(([objectiveId, taskForm]) => Object.freeze({ objectiveId, taskForm }))),
  sourceReferences: Object.freeze(entry.sourceReferences),
  lastReviewed: entry.lastReviewed || REVIEW_DATE,
})));

const ENRICHMENT_FAMILIES = Object.freeze(skills.ENRICHMENT_FAMILIES);
const FORM_SKILLS = Object.freeze(skills.FORM_SKILLS);
const CARRIES_ON = Object.freeze(skills.CARRIES_ON);
const { ABOUT_ADDED } = skills;

/** @type {WrittenFact[]} */
const WRITTEN_FACTS = ["majorKeys", "minorKeys", "minorScaleForms", "timeSignatures", "metreTypes", "clefs", "pitches", "noteValues", "rests", "tuplets",
  "doubleAccidentals", "intervalNumbers", "intervals", "chords", "inversions", "cadences", "cadenceKeys", "transposingKeys"];

const emptyScope = () => /** @type {Record<string, any[]>} */ (Object.fromEntries(WRITTEN_FACTS.map((fact) => [fact, []])));

// A stage of SCOPE with its pitch ranges and compound intervals written out.
function expanded({ compoundIntervals, ...facts }) {
  const out = { ...facts };
  if (facts.pitches) out.pitches = facts.pitches.flatMap(({ clef, from, to }) => pitchesFrom(clef, from, to));
  if (compoundIntervals) out.intervals = facts.intervals.concat(facts.intervals.map(compound));
  return out;
}

function writtenScope(stages) {
  const scope = {};
  let previous = emptyScope();
  Object.keys(stages).map(Number).sort((a, b) => a - b).forEach((stage) => {
    /** @type {Record<string, any[]>} */
    const facts = {};
    const added = {};
    const own = expanded(stages[stage]);
    WRITTEN_FACTS.forEach((fact) => {
      facts[fact] = Object.freeze((own[fact] || previous[fact]).slice());
      added[fact] = Object.freeze(facts[fact].filter((item) => !previous[fact].includes(item)));
    });
    scope[stage] = Object.freeze({ ...facts, added: Object.freeze(added) });
    previous = facts;
  });
  return Object.freeze(scope);
}

// The lines and spaces of `clef` from `low` to `high`, lowest first.
function pitchesFrom(clef, low, high) {
  const [from, to] = [low, high].map((name) => M.diatonic(M.spelled(name[0], 0, Number(name[1]))));
  return Array.from({ length: to - from + 1 }, (_, i) => `${clef} ${M.spelledNoteName(M.fromDiatonic(from + i))}`);
}

// An octave above a simple interval, same quality: a major 2nd gives a major 9th.
function compound(name) {
  const [quality, number] = name.split(" ");
  return `${quality} ${number === "octave" ? 15 : parseInt(number, 10) + 7}th`;
}
const isCompound = (name) => parseInt(name.split(" ")[1], 10) > 8;

const WRITTEN_SCOPE = writtenScope(scopeTables.SCOPE);
const TUPLET_VALUES = Object.freeze(scopeTables.TUPLET_VALUES);

// { stage: { degree: [inversion] } }, with degrees from 1 and inversions from 0.
const SEVENTHS = Object.freeze(Object.fromEntries(Object.entries(scopeTables.SEVENTHS).map(([stage, chords]) =>
  [stage, Object.fromEntries(Object.entries(chords).map(([numeral, letters]) =>
    [M.romanDegree(numeral), letters.map((letter) => "abcd".indexOf(letter))]))])));

const STAGE_OF = new Map(MANIFEST.flatMap((entry) => entry.implementations.map((x) => [x.objectiveId, entry.stage])));

// Shares of what a stage adds that FIRST_TAUGHT gives by a word, for a skill that teaches only part of it.
const SHARES = { simple: (name) => !isCompound(name), compound: isCompound };
const mapValues = (map, fn) => Object.fromEntries(Object.entries(map).map(([key, value]) => [key, fn(value, key)]));
const FIRST_TAUGHT = Object.freeze(mapValues(skills.FIRST_TAUGHT, (taught, id) => mapValues(taught, (values, fact) => {
  const inShare = typeof values === "string" && SHARES[values];
  return inShare ? WRITTEN_SCOPE[STAGE_OF.get(id)].added[fact].filter(inShare) : values;
})));

/**
 * The new things a skill's own teaching question must use, one of them at least:
 * { fact: values }, or {} where every question on the skill is new. `isNew` says
 * whether no lower grade teaches the skill.
 */
function practisedBy(familyId, stage, isNew) {
  const { added } = WRITTEN_SCOPE[stage];
  const only = (facts) => Object.fromEntries(facts.map((fact) => [fact, added[fact]]));
  if (ABOUT_ADDED[familyId]) return only(ABOUT_ADDED[familyId]);
  if (FIRST_TAUGHT[familyId]) return firstTaughtBy(familyId, stage);
  // A note further from the staff is new only to a question on ledger lines.
  return isNew ? {} : only(WRITTEN_FACTS.filter((fact) => fact !== "pitches"));
}

/** What a skill at `stage` is the first to teach: { fact: values }. */
function firstTaughtBy(familyId, stage) {
  return Object.fromEntries(Object.entries(FIRST_TAUGHT[familyId] || {})
    .map(([fact, values]) => [fact, values === "all" ? WRITTEN_SCOPE[stage].added[fact] : values]));
}

const LISTENING = Object.freeze(listeningSkills.LISTENING.map(({ id, test, params = {} }) =>
  Object.freeze({ id, grade: Number(test.split("/")[0]), test, params: Object.freeze(params) })));
const EAR_TRAINING = Object.freeze(listeningSkills.EAR_TRAINING.map(({ id, grade, answers }) =>
  Object.freeze({ id, grade, params: Object.freeze({ answers: Object.freeze(answers) }) })));

const EAR_TRAINING_IDS = new Set(EAR_TRAINING.map((task) => task.id));

/** Whether an objective is one of EAR_TRAINING. */
const isEarTraining = (objectiveId) => EAR_TRAINING_IDS.has(objectiveId);

/** Whether a question family goes past what its grade asks for. */
const isEnrichment = (familyId) => ENRICHMENT_FAMILIES.includes(familyId) || isEarTraining(familyId);

const familiesOf = (entry) => entry.implementations.map((x) => x.objectiveId);
const ENTRY_OF = new Map(MANIFEST.map((entry) => [entry.id, entry]));
// A family builds on all of its entry's prerequisites and, unless it introduces
// something itself, on the families of its own entry that do.
const PREREQUISITES = new Map(MANIFEST.flatMap((entry) => {
  const needed = entry.prerequisiteIds.flatMap((id) => familiesOf(ENTRY_OF.get(id)));
  const introducing = familiesOf(entry).filter((id) => FIRST_TAUGHT[id]);
  return familiesOf(entry).map((id) => [id, FIRST_TAUGHT[id] ? needed : needed.concat(introducing)]);
}));

/** The ids of the question families that `familyId` builds on directly. */
function prerequisitesOf(familyId) {
  return PREREQUISITES.get(familyId) || [];
}

const api = {
  TASK_FORMS,
  SPECIFICATION,
  MANIFEST,
  ENRICHMENT_FAMILIES,
  isEnrichment,
  isEarTraining,
  WRITTEN_FACTS,
  WRITTEN_SCOPE,
  TUPLET_VALUES,
  SEVENTHS,
  FIRST_TAUGHT,
  firstTaughtBy,
  practisedBy,
  emptyScope,
  prerequisitesOf,
  FORM_SKILLS,
  CARRIES_ON,
  LISTENING,
  EAR_TRAINING,
};

export default api;
