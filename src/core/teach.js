/* core/teach.js - guided teaching: a grade's new skills as chapters of steps.
 *
 * A chapter is one written topic and a step one thing to learn in it: a
 * learning objective with its short lesson, a small group of terms or signs
 * (topic.vocabulary), or the whole lesson of a topic that has no questions.
 * What the learner has been taught (core/state.js `taught`) is kept by skill and
 * by word, not by step, so regrouping words cannot mark one that was never
 * shown. It is apart from the SRS: being shown something is not knowing it.
 *
 * Default export: the module's API object.
 *   chapter(content, topicId) -> { topic, steps }, or null
 *   chapters(content, grade)  -> the grade's chapters, in syllabus order
 *   progress(chapters, taught) -> { done, total, next }: `next` is the first
 *        chapter with a step left, or null
 *   nextChapter(chapters, topicId, taught) -> the next chapter with a step
 *        left, looking on from `topicId` and then from the start, or null
 *   nextStep(chapter, taught) -> index of the first step left, 0 if none is
 *   isTaught(content, topic, objectiveId, taught) -> whether every step on the
 *        skill was taken
 *   newClefs(content, question, grade, isNew) -> [{ clef, objectiveId }]: the
 *        clefs a question, or a part of a set, prints where isNew(topic,
 *        objectiveId) holds for the skill that first teaches each. Above Grade 1
 *        a learner is taken to read treble and bass.
 *
 * A step is { objectiveId, covers, title, lesson, words, recap, check }:
 *   covers  ids of what it teaches, as kept in `taught`
 *   lesson  { point, examples, facts }, { html } for a topic with no questions, or null
 *   words   [{ name, language, meaning, note, spec }], or null
 *   recap   () => { grade, title, point } of the same skill at the nearest lower
 *           grade that has it, or null
 *   check   (rng) => question on just this step, or null. It asks about nothing
 *           that a later step teaches.
 */
import topicsApi from "./topics.js";
import session from "./session.js";
import givesAway from "./gives-away.js";
import curriculum from "./curriculum-manifest.js";
import objectives from "./objectives.js";
import questionScope from "./question-scope.js";

const MAX_DRAWS = 200;

// Every written skill in syllabus order, with the facts it is the first to teach.
function firstTeachings(content) {
  return topicsApi.list(content, { curriculum: "written" })
    .flatMap((topic) => (topic.objectives || []).map(({ id }) => ({ topic, id, facts: curriculum.firstTaughtBy(id, topic.grade) })));
}

// What written theory may draw on once every step up to and including the one on
// `objectiveId` has been taken, in the form of a WRITTEN_SCOPE entry.
function taughtScope(content, objectiveId) {
  const scope = Object.fromEntries(curriculum.WRITTEN_FACTS.map((fact) => [fact, []]));
  for (const { id, facts } of firstTeachings(content)) {
    Object.entries(facts).forEach(([fact, values]) => scope[fact].push(...values));
    if (id === objectiveId) return scope;
  }
  return scope;
}

// The values of its grade's scope that a question uses before they are taught.
// A time signature matters only where rhythm is asked about: elsewhere it is
// printed at the start of the staff and answers nothing.
function untaught(q, grade, taught) {
  const named = questionScope.namedValues(q);
  return Object.entries(questionScope.FACTS).filter(([fact]) => fact !== "timeSignatures" || q.meta.strand === "rhythm")
    .flatMap(([fact, { allowed }]) => {
      const known = allowed(taught);
      const inGrade = allowed(curriculum.WRITTEN_SCOPE[grade]);
      return named[fact].filter((value) => inGrade.includes(value) && !known.includes(value));
    });
}

// The objectives of a grade whose steps come after the one on `objectiveId`.
function laterSkills(content, grade, objectiveId) {
  const ids = topicsApi.list(content, { curriculum: "written" }).filter((t) => t.grade === grade).flatMap((t) => (t.objectives || []).map((o) => o.id));
  return ids.slice(ids.indexOf(objectiveId) + 1).map(objectives.stem);
}

// A question that needs nothing from a later step and that this step's own
// staves do not answer.
function drawCheck(content, topic, objective, examples) {
  let taught, later;
  return (rng) => {
    taught = taught || taughtScope(content, objective.id);
    later = later || laterSkills(content, topic.grade, objective.id);
    let q;
    for (let i = 0; i < MAX_DRAWS; i++) {
      q = topic.questions.forObjective(objective.id, rng);
      if (!examples.some((x) => givesAway.givesAway(x, q)) && !later.includes(curriculum.FORM_SKILLS[q.meta.examForm])
        && !untaught(q, topic.grade, taught).length) break;
    }
    return q;
  };
}

function recapOf(content, unit) {
  const below = session.gradeLadder(content, unit, unit.grade).slice(0, -1).pop();
  if (!below) return null;
  const { id, title } = below.scheduledObjective;
  return { grade: below.grade, title, point: below.microLessons[id].point };
}

function objectiveSteps(content, topic, objective) {
  const lesson = topic.microLessons[objective.id];
  const groups = (topic.vocabulary || []).filter((g) => g.objectiveId === objective.id);
  if (groups.length) {
    return groups.map((g, i) => ({
      objectiveId: objective.id, covers: g.words.map((w) => w.id), title: g.title, lesson: i ? null : { point: lesson.point, examples: [], facts: null }, words: g.words, recap: () => null, check: g.check,
    }));
  }
  return [{
    objectiveId: objective.id, covers: [objective.id], title: objective.title, lesson, words: null,
    recap: () => recapOf(content, session.objectiveUnit(topic, objective.id)),
    check: drawCheck(content, topic, objective, lesson.examples),
  }];
}

function chapterOf(content, topic) {
  const steps = typeof topic.questions === "function"
    ? topic.objectives.flatMap((o) => objectiveSteps(content, topic, o))
    : [{ objectiveId: null, covers: [topic.id], title: topic.title, lesson: { html: topic.what }, words: null, recap: () => null, check: null }];
  return { topic, steps };
}

function chapter(content, topicId) {
  const topic = topicsApi.find(content, topicId, { curriculum: "written" });
  return topic ? chapterOf(content, topic) : null;
}

function chapters(content, grade) {
  return topicsApi.list(content, { curriculum: "written" }).filter((t) => t.grade === grade).map((t) => chapterOf(content, t));
}

const isDone = (step, taught) => step.covers.every((id) => taught[id]);
const stepsLeft = (c, taught) => c.steps.filter((s) => !isDone(s, taught)).length;

function progress(list, taught) {
  const total = list.reduce((n, c) => n + c.steps.length, 0);
  const left = list.reduce((n, c) => n + stepsLeft(c, taught), 0);
  return { done: total - left, total, next: list.find((c) => stepsLeft(c, taught)) || null };
}

function nextChapter(list, topicId, taught) {
  const at = list.findIndex((c) => c.topic.id === topicId);
  return list.slice(at + 1).concat(list.slice(0, at + 1)).find((c) => stepsLeft(c, taught)) || null;
}

function nextStep(c, taught) {
  return Math.max(0, c.steps.findIndex((s) => !isDone(s, taught)));
}

function isTaught(content, topic, objectiveId, taught) {
  const steps = chapterOf(content, topic).steps.filter((s) => s.objectiveId === objectiveId);
  return steps.length > 0 && steps.every((s) => isDone(s, taught));
}

function newClefs(content, question, grade, isNew) {
  const printed = questionScope.clefsPrinted(question);
  if (!printed.length) return [];
  return firstTeachings(content).filter(({ topic }) => topic.grade > 1 || grade <= 1)
    .flatMap(({ topic, id, facts }) => (facts.clefs || [])
      .filter((clef) => printed.includes(clef) && isNew(topic, id))
      .map((clef) => ({ clef, objectiveId: id })));
}

const api = { chapter, chapters, progress, nextChapter, nextStep, isTaught, newClefs };

export default api;
