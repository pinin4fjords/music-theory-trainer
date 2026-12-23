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
const { synonyms, overlaps, relatedTerms, termSubjects, termIs, termExplain, termsUpTo, termsAt, soundOf, unlike, inFamily, PERCUSSION, membersOf } = terminology;

// Terms with one stem, such as sforzando and sforzato, can be paired by eye.
const stems = (t) => t.term.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3).map((w) => w.slice(0, 4));
const sameStem = (a, b) => stems(a).some((stem) => stems(b).includes(stem));
const alike = (t, pool) => pool.filter((x) => x !== t && x.cat === t.cat && synonyms(x, t) && !sameStem(x, t));

// The terms up to a grade that have another like them, and those it adds.
const MATCHED = new Map();
function matchedTerms(grade) {
  if (!MATCHED.has(grade)) {
    const all = termsUpTo(grade).filter((t) => alike(t, termsUpTo(grade)).length);
    MATCHED.set(grade, { all, added: all.filter((t) => termsAt(grade).includes(t)) });
  }
  return MATCHED.get(grade);
}

function similarTermQuestion(rng, grade) {
  const pool = termsUpTo(grade);
  const { all, added } = matchedTerms(grade);
  const t = pickAdded(rng, all, added);
  const answer = pick(rng, alike(t, pool));
  const related = relatedTerms(t, pool.filter((x) => !overlaps(x, t) && !synonyms(x, answer)));
  const tiers = related.map((tier) => tier.map((x) => x.term));
  // Few terms have a match, so two wrong choices are terms that do, of the same
  // kind if possible. Otherwise the only one ever asked for would stand out.
  const matched = related.map((tier) => rng.shuffle(tier.filter((x) => all.includes(x) && (x.cat === t.cat || x.cat !== "qualifier"))));
  tiers.unshift([...new Set(matched.flat().map((x) => x.term))].slice(0, 2));
  // The other is of the same kind, so that the answer is not the only one that
  // is. It repeats a word of the term if it can, as in Con brio and Con dolore,
  // so that a repeated word does not mark the answer either.
  const kin = related[1];
  const echoes = kin.filter((x) => givesAway.sharedWords(x.term, t.term).length);
  tiers.unshift([pick(rng, echoes.length ? echoes : kin).term]);
  return withNotes({
    prompt: `Which term is closest in meaning to <b>${t.term}</b>?`,
    choices: tieredChoices(rng, answer.term, tiers),
    answer: answer.term,
    explanation: `${termIs(t)} ${termIs(answer)} ${answer.note}`,
    meta: { about: [...termSubjects(t), ...termSubjects(answer)] },
  }, (c) => termIs(pool.find((x) => x.term === c)));
}

function termStatementQuestion(rng, grade) {
  const pool = termsUpTo(grade);
  const first = pickAdded(rng, pool, termsAt(grade));
  const isTrue = rng.bool();
  const related = relatedTerms(first, pool.filter((x) => !overlaps(x, first))).find((tier) => tier.length);
  // Either of the two may be the term, so each meaning is as often false as true.
  const [t, other] = rng.shuffle([first, pick(rng, related)]);
  return trueOrFalse(`<b>${t.term}</b> means <b>${isTrue ? t.meaning : other.meaning}</b>.`, isTrue, [], { explanation: termExplain(t), meta: { about: termSubjects(t) } });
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
// asked; `about` names what it tests.
const STATEMENTS = {
  family: (rng, isTrue, pool) => {
    const { inst, claim: family } = claimAbout(rng, isTrue, pool.filter(inFamily), (i) => i.family);
    return { says: `The <b>${FAMILY_ADJECTIVE[family]}</b> family includes the <b>${inst.name}</b>.`,
      why: `The <b>${FAMILY_ADJECTIVE[inst.family]}</b> family includes the ${inst.name}: ${FAMILY_WHY[inst.family]}.`, about: [inst.name] };
  },
  range: (rng, isTrue) => {
    const family = pick(rng, Object.keys(FAMILY_EXTREMES));
    const extremes = FAMILY_EXTREMES[family];
    // A false statement names the other extreme: an instrument that is neither would
    // make any statement naming it false.
    const [end, otherEnd] = rng.shuffle(["highest", "lowest"]);
    const members = membersOf(family);
    return { says: `Of the ${andList(members)}, the <b>${extremes[isTrue ? end : otherEnd]}</b> sounds <b>${end}</b>.`,
      why: `The <b>${extremes[end]}</b> sounds ${end}: ${extremes.why}.`, about: [extremes[end]] };
  },
  pitch: (rng, isTrue, pool) => {
    const { inst, claim } = claimAbout(rng, isTrue, PERCUSSION.filter((i) => pool.includes(i)), (i) => i.pitch);
    return { says: `The sounds of the <b>${inst.name}</b> are of <b>${claim} pitch</b>.`,
      why: `The sounds of the ${inst.name} are of <b>${inst.pitch} pitch</b>: ${PITCH_WHY[inst.pitch]}.`, about: [inst.name] };
  },
  sound: (rng, isTrue, pool) => {
    const { inst, claim } = claimAbout(rng, isTrue, pool, soundOf, (a, b) => unlike(a).includes(b));
    return { says: `This is what produces the sound of the <b>${inst.name}</b>: <b>${claim}</b>.`,
      why: `The sound of the ${inst.name} comes from <b>${soundOf(inst)}</b>.`, about: [inst.name] };
  },
  clef: (rng, isTrue, pool) => {
    const { inst, claim: clef } = claimAbout(rng, isTrue, pool.filter((i) => i.clef), (i) => i.clef);
    return { says: `Music for the <b>${inst.name}</b> is normally written in the <b>${clef} clef</b>.`,
      why: `Music for the ${inst.name} is normally written in the <b>${inst.clef} clef</b>${inst.upper ? `, with the ${inst.upper} clef for its higher notes` : ""}.`, about: [inst.name] };
  },
  voice: (rng, isTrue) => {
    const [high, low] = rng.shuffle(VOICES.map((_, i) => i)).slice(0, 2).sort((a, b) => a - b).map((i) => VOICES[i].name);
    const first = rng.bool() ? high : low;
    const second = first === high ? low : high;
    return { says: `${aOrAn(first) === "an" ? "An" : "A"} <b>${first}</b> voice has a <b>${(first === low) === isTrue ? "lower" : "higher"}</b> range than ${aOrAn(second)} <b>${second}</b> voice.`,
      why: `From highest to lowest the voices are ${andList(VOICES.map((v) => v.name))}.`, about: [high, low] };
  },
};
const STATEMENT_KINDS = { 4: ["family", "range", "pitch"], 5: Object.keys(STATEMENTS) };

function instrumentStatementQuestion(rng, grade) {
  const isTrue = rng.bool();
  const pool = INSTRUMENTS.filter((i) => i.lvl <= grade);
  const { says, why, about } = STATEMENTS[pick(rng, STATEMENT_KINDS[grade])](rng, isTrue, pool);
  return trueOrFalse(says, isTrue, [], { explanation: why, meta: { about } });
}

const api = { similarTermQuestion, termStatementQuestion, instrumentStatementQuestion };

export default api;
