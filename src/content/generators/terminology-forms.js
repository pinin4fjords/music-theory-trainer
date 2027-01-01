// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/terminology-forms.js - questions on terms, instruments
 * and voices in the forms a written exam sets them: a term to match with one
 * like it, and statements to judge.
 *
 * Each takes the seeded rng and a grade and draws on every term, instrument
 * and voice up to that grade. content/exam-forms.js says which skills ask them.
 */
import givesAway from "../../core/gives-away.js";
import helpers from "../helpers.js";
import instrumentsData from "../data/instruments.js";
import terminology from "./terminology.js";

const { pick, pickAdded, tieredChoices, withNotes, trueOrFalse, aOrAn, andList } = helpers;
const { INSTRUMENTS, FAMILY_ADJECTIVE, FAMILY_EXTREMES, FAMILY_WHY, PITCH_WHY, VOICES } = instrumentsData;
const { synonyms, overlaps, relatedTerms, termSubjects, practisedTerm, termName, termIs, clefNamed, termExplain, termsUpTo, termsAt, soundOf, unlike, inFamily, revision, upperClef, PERCUSSION, membersOf } = terminology;

// Terms with one stem, such as sforzando and sforzato, can be paired by eye.
const stems = (t) => t.term.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3).map((w) => w.slice(0, 4));
const sameStem = (a, b) => stems(a).some((stem) => stems(b).includes(stem));
const alike = (t, pool) => pool.filter((x) => x !== t && x.cat === t.cat && synonyms(x, t) && !sameStem(x, t));

// The terms up to a grade that have others like them, those it adds, and what each is like.
const MATCHED = new Map();
function matchedTerms(grade) {
  if (!MATCHED.has(grade)) {
    const pool = termsUpTo(grade);
    const like = new Map(pool.map((t) => /** @type {const} */ ([t, alike(t, pool)])).filter(([, terms]) => terms.length));
    const all = [...like.keys()];
    MATCHED.set(grade, { like, all, added: all.filter((t) => termsAt(grade).includes(t)) });
  }
  return MATCHED.get(grade);
}

// Enough to have three wrong terms, of the same kind if there are any.
const ANSWERS_DRAWN = 40;

function similarTermQuestion(rng, grade) {
  const pool = termsUpTo(grade);
  const { like, all, added } = matchedTerms(grade);
  const drawPair = () => { const t = pickAdded(rng, all, added); return { t, answer: pick(rng, like.get(t)) }; };
  const { t, answer } = drawPair();
  const fits = (x) => !overlaps(x, t) && !synonyms(x, answer);
  const related = relatedTerms(t, pool.filter(fits));
  // Few terms have a match, and some are the match of many, so wrong terms are drawn as
  // answers are. One that is usually right would stand out among those that never are.
  const drawn = [...new Set(Array.from({ length: ANSWERS_DRAWN }, () => drawPair().answer))].filter((x) => fits(x) && (x.cat === t.cat || x.cat !== "qualifier"));
  // Some are of the same kind, so that the answer is not the only one that is.
  const kin = drawn.filter((x) => x.cat === t.cat);
  // One repeats a word of the term if it can, as in Con brio and Con dolore, so that a
  // repeated word does not mark the answer either.
  const echo = rng.shuffle(related[1].filter((x) => like.has(x) && givesAway.sharedWords(x.term, t.term).length)).slice(0, 1);
  const sameKind = kin.length ? kin.slice(0, 2) : rng.shuffle(related[1]).slice(0, 1);
  const closest = [...echo, ...sameKind, ...drawn];
  const tiers = closest.map((x) => [x.term]).concat(related.map((tier) => tier.map((x) => x.term)));
  return withNotes({
    prompt: `Which term is closest in meaning to ${termName(t)}?`,
    choices: tieredChoices(rng, answer.term, tiers),
    answer: answer.term,
    explanation: `${termIs(t)} ${termIs(answer)} ${answer.note}`,
    meta: { about: [...termSubjects(t), ...termSubjects(answer)], practised: practisedTerm(t) },
  }, (c) => termIs(pool.find((x) => x.term === c)));
}

function termStatementQuestion(rng, grade) {
  const pool = termsUpTo(grade);
  const first = pickAdded(rng, pool, termsAt(grade));
  const isTrue = rng.bool();
  const related = relatedTerms(first, pool.filter((x) => !overlaps(x, first))).find((tier) => tier.length);
  // Either of the two may be the term, so each meaning is as often false as true.
  const [t, other] = rng.shuffle([first, pick(rng, related)]);
  return trueOrFalse(`${termName(t)} means <b>${isTrue ? t.meaning : other.meaning}</b>.`, isTrue, [], { explanation: termExplain(t), meta: { about: termSubjects(t), practised: practisedTerm(t) } });
}

// An instrument and what a statement claims of it, where factOf(instrument) is the
// truth. Two facts that `differ` are drawn, and a false statement claims the second of
// an instrument that has the first. Either could have come first, so each claim, and
// each instrument, is as often in a false statement as in a true one.
function claimAbout(rng, isTrue, pool, factOf, differ = (_a, _b) => true) {
  const facts = [...new Set(pool.map(factOf))];
  const [own, another] = pick(rng, facts.flatMap((a) => facts.filter((b) => a !== b && differ(a, b)).map((b) => [a, b])));
  return { inst: pick(rng, pool.filter((i) => factOf(i) === own)), claim: isTrue ? own : another };
}

// Each returns { says, why, about } for a statement that is true or not as
// asked; `about` and `fact` say what it tests, and `restsOn` a skill it needs.
const STATEMENTS = {
  family: (rng, isTrue, pool, grade) => {
    const { inst, claim: family } = claimAbout(rng, isTrue, pool.filter(inFamily), (i) => i.family);
    return { says: `The <b>${FAMILY_ADJECTIVE[family]}</b> family includes the <b>${inst.name}</b>.`,
      why: `The <b>${FAMILY_ADJECTIVE[inst.family]}</b> family includes the ${inst.name}: ${FAMILY_WHY[inst.family]}.`, about: [inst.name], fact: `${inst.name} family`, ...revision(grade, inst) };
  },
  range: (rng, isTrue, pool, grade) => {
    const family = pick(rng, Object.keys(FAMILY_EXTREMES));
    const extremes = FAMILY_EXTREMES[family];
    // A false statement names the other extreme: an instrument that is neither would
    // make any statement naming it false.
    const [end, otherEnd] = rng.shuffle(["highest", "lowest"]);
    const members = membersOf(family);
    const extreme = pool.find((i) => i.name === extremes[end]);
    return { says: `Of the ${andList(members)}, the <b>${extremes[isTrue ? end : otherEnd]}</b> sounds <b>${end}</b>.`,
      why: `The <b>${extremes[end]}</b> sounds ${end}: ${extremes.why}.`, about: [extremes[end]], ...revision(grade, extreme) };
  },
  pitch: (rng, isTrue, pool, grade) => {
    const { inst, claim } = claimAbout(rng, isTrue, PERCUSSION.filter((i) => pool.includes(i)), (i) => i.pitch);
    return { says: `The sounds of the <b>${inst.name}</b> are of <b>${claim} pitch</b>.`,
      why: `The sounds of the ${inst.name} are of <b>${inst.pitch} pitch</b>: ${PITCH_WHY[inst.pitch]}.`, about: [inst.name], fact: `${inst.name} pitch`, restsOn: "terminology.instruments.percussion", ...revision(grade, inst) };
  },
  sound: (rng, isTrue, pool) => {
    const { inst, claim } = claimAbout(rng, isTrue, pool, soundOf, (a, b) => unlike(a).includes(b));
    return { says: `This is what produces the sound of the <b>${inst.name}</b>: <b>${claim}</b>.`,
      why: `The sound of the ${inst.name} comes from <b>${soundOf(inst)}</b>.`, about: [inst.name], fact: `${inst.name} sound` };
  },
  clef: (rng, isTrue, pool, grade) => {
    const { inst, claim: clef } = claimAbout(rng, isTrue, pool.filter((i) => i.clef), (i) => i.clef);
    const upper = upperClef(grade, inst);
    return { says: `Music for the <b>${inst.name}</b> is normally written in the <b>${clefNamed(clef)}</b>.`,
      why: `Music for the ${inst.name} is normally written in the <b>${inst.clef} clef</b>${upper ? `, with the ${upper} clef for its higher notes` : ""}.`, about: [inst.name], fact: `${inst.name} clef`, ...revision(grade, inst) };
  },
  voice: (rng, isTrue) => {
    const [high, low] = rng.shuffle(VOICES.map((_, i) => i)).slice(0, 2).sort((a, b) => a - b).map((i) => VOICES[i].name);
    const first = rng.bool() ? high : low;
    const second = first === high ? low : high;
    return { says: `${aOrAn(first) === "an" ? "An" : "A"} <b>${first}</b> voice has a <b>${(first === low) === isTrue ? "lower" : "higher"}</b> range than ${aOrAn(second)} <b>${second}</b> voice.`,
      why: `From highest to lowest the voices are ${andList(VOICES.map((v) => v.name))}.`, about: [high, low] };
  },
};
const STATEMENT_KINDS = { 4: ["family", "range", "pitch", "clef"], 5: Object.keys(STATEMENTS) };

function instrumentStatementQuestion(rng, grade) {
  const isTrue = rng.bool();
  const pool = INSTRUMENTS.filter((i) => i.lvl <= grade);
  const { says, why, ...meta } = STATEMENTS[pick(rng, STATEMENT_KINDS[grade])](rng, isTrue, pool, grade);
  return trueOrFalse(says, isTrue, [], { explanation: why, meta });
}

const api = { similarTermQuestion, termStatementQuestion, instrumentStatementQuestion };

export default api;
