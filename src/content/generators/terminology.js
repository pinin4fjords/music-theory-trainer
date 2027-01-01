// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/terminology.js - question generators for the terminology
 * strand: terms, signs, ornaments, and instruments and voices.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import curriculum from "../../core/curriculum-manifest.js";
import givesAway from "../../core/gives-away.js";
import helpers from "../helpers.js";
import ornamentsData from "../data/ornaments.js";
import termsData from "../data/terms.js";
import signsData from "../data/signs.js";
import instrumentsData from "../data/instruments.js";
import gradeScope from "../grade-scope.js";
import ringing from "../rings.js";

const { pick, pickByAnswer, pickAdded, choices, tieredChoices, aOrAn, andList, clefWalk, cap, ended, kept, noteList, phrase,
  tieSpec, withNotes, diatonicShift, drawUntil, melodic, placeFrom, asked, crossedStaves, staveChoices, altered } = helpers;
const { pickScopeKey } = gradeScope;
const { ORNAMENTS, INVERTED_TURN, ORNAMENT_HISTORY } = ornamentsData;
const { TERMS, LANG_NAME } = termsData;
const { SIGNS } = signsData;
const { INSTRUMENTS, agree, FAMILY_SOUND, LIKE_SOUNDS, CLEF_WHY, FAMILIES, FAMILY_ADJECTIVE, FAMILY_EXTREMES, FAMILY_WHY,
  PITCH_WHY, VOICES } = instrumentsData;
const SCOPE = curriculum.WRITTEN_SCOPE;

const oneOf = (o) => (o.plural ? `<b>${o.name}</b>` : `${aOrAn(o.name)} <b>${o.name}</b>`);
const ornamentIs = (o) => (o.plural ? `<b>${cap(o.name)}</b> are ${o.desc}.` : `${cap(oneOf(o))} is ${o.desc}.`);
const ornamentLooks = (o) => `The sign for ${oneOf(o)} is ${o.looks}.`;
const nameOrigin = (o) => (o.ety ? `The name is ${o.ety}. ` : o.alias ? `It is also called ${o.alias}. ` : "");

// One flex item, so that a choice button keeps the sign and its name together.
const withGlyph = (name) => `<span>${N.nameWithGlyph(name)}</span>`;

const named = (list, name) => list.find((x) => x.name === name);

function realise(o, main, sig) { return o.shape.map((step) => M.stepInKey(main, step, sig)); }

function withSign(o, main, sig) {
  if (o.sign.ornament) return Object.assign({}, main, { ornament: o.sign.ornament });
  if (o.sign.several) return Object.assign({}, main, { grace: { notes: o.shape.slice(0, -1).map((step) => [M.stepInKey(main, step, sig)]) } });
  return Object.assign({}, main, { grace: { note: M.stepInKey(main, o.shape[0], sig), slash: !!o.sign.slash } });
}

// An ornament, with its grace notes on either side of its main note: the side does not tell
// an acciaccatura from an appoggiatura.
function drawOrnament(rng, list = ORNAMENTS) {
  const o = pick(rng, list);
  return o.sign.grace && rng.bool() ? { ...o, shape: o.shape.map((step) => -step || 0) } : o;
}

const G4_ORNAMENT_NOTES = [["E", 4], ["F", 4], ["G", 4], ["A", 4], ["B", 4], ["C", 5], ["D", 5], ["E", 5]];

// Grade 4: recognise an ornament sign drawn on the staff.
function ornamentQuestion(rng) {
  const o = drawOrnament(rng);
  const [letter, octave] = pick(rng, G4_ORNAMENT_NOTES);
  const main = M.spelled(letter, 0, octave);
  const spec = { clef: "treble", notes: [withSign(o, main, null)] };
  const played = realise(o, main, null);
  const playIt = () => audio.sequence(played, 0.13, 0.16);
  const sounds = `On this ${letter} it sounds <b>${noteList(played)}</b>.`;
  if (rng.bool(0.6)) {
    return withNotes({
      ...asked(`Which ornament does this sign show?`, spec),
      choices: choices(rng, o.name, ORNAMENTS.map((x) => x.name)),
      answer: o.name,
      explanation: `${cap(o.looks)} marks ${oneOf(o)}: ${o.desc}. ${sounds} ${nameOrigin(o)}${ORNAMENT_HISTORY}`,
      audio: playIt,
      meta: { about: [o.name] },
    }, (c) => ornamentLooks(named(ORNAMENTS, c)));
  }
  return withNotes({
    ...asked(`What does the ornament sign on this note tell the player to do?`, spec),
    choices: choices(rng, o.desc, ORNAMENTS.map((x) => x.desc)),
    answer: o.desc,
    explanation: `${o.plural ? "These are" : "This is"} ${oneOf(o)}: ${o.desc}. ${sounds} ${nameOrigin(o)}${ORNAMENT_HISTORY}`,
    audio: playIt,
    meta: { about: [o.name] },
  }, (c) => ornamentLooks(ORNAMENTS.find((x) => x.desc === c)));
}

// Grade 5: name the ornament that some notes of a melody write out in full. Grade 6
// asks for the other direction, realising a sign.
//
// How each ornament of a crotchet is written out, note by note.
const as = (duration, dots = 0) => ({ duration, dots });
const DEMI = as("32");
const WRITTEN_OUT = {
  trill: [...Array(6).fill(DEMI), as("16")],
  "upper mordent": [DEMI, DEMI, as("8", 1)],
  "lower mordent": [DEMI, DEMI, as("8", 1)],
  turn: Array(4).fill(as("16")),
  "inverted turn": Array(4).fill(as("16")),
  acciaccatura: [DEMI, as("8", 2)],
  appoggiatura: [as("8"), as("8")],
  "grace notes": [DEMI, DEMI, as("8", 1)],
  "slow grace notes": [as("8"), as("16"), as("16")],
};
// A bar of three crotchets, then a crotchet and a minim on the key note.
const HOST_RHYTHM = ["q", "q", "q", "q", "h"];

// The notes of a short melody in the key of `sig`, any but the last of which can take an ornament.
function hostMelody(rng, tonic, sig) {
  return drawUntil(() => {
    const steps = [pick(rng, [0, 2, 4])];
    for (let i = 0; i < 3; i++) steps.push(steps[i] + pick(rng, [-2, -1, 1, 2]));
    return [...steps, 0];
  }, (steps) => steps.some((s) => s === 2) && [1, 2, 4].includes(steps[3]) && steps.every((s) => s >= -2 && s <= 5)
    && steps.slice(1).every((s, i) => melodic(M.stepInKey(tonic, steps[i], sig), M.stepInKey(tonic, s, sig))))
    .map((step) => M.stepInKey(tonic, step, sig));
}

function ornamentSignQuestion(rng) {
  const o = drawOrnament(rng);
  const { key, mode, label: k } = pickScopeKey(rng, 5);
  const sig = M.keySignature(key, mode);
  const tonic = placeFrom([M.parseSpelled(key, 4)], M.spelled("E", 0, 4))[0];
  const melody = hostMelody(rng, tonic, sig);
  const at = rng.int(0, melody.length - 2);
  const main = melody[at];
  const played = realise(o, main, sig);
  const written = played.map((n, i) => ({ ...n, ...WRITTEN_OUT[o.name][i] }));
  const notes = melody.flatMap((n, i) => (i === at ? written : [{ ...n, duration: HOST_RHYTHM[i] }]));
  const barlines = RM.expectedBarlines({ timeSignature: "3/4", events: notes });
  const spec = { clef: "treble", keySignature: sig, timeSignature: "3/4", notes, barlines, endBar: "final",
    beams: RM.barBeams({ timeSignature: "3/4", events: notes, barlines }), brackets: [[at, at + written.length - 1]] };
  const words = (key) => `In ${key}, the notes under the bracket in this melody are an ornament written out in full. Which ornament is it?`;
  return withNotes({
    ...asked(words(`<b>${k}</b>`), spec),
    choices: choices(rng, o.name, ORNAMENTS.map((x) => x.name)).map(withGlyph),
    answer: withGlyph(o.name),
    explanation: `${noteList(played)} ${o.plural ? "shows" : "is"} ${oneOf(o)} on ${M.spelledName(main)}: ${o.desc}. A composer writes ${o.looks} instead${o.sign.ornament ? ", and the player takes the note above or below from the key signature" : ""}.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
    meta: { about: [o.name] },
  }, (c) => ornamentIs(named(ORNAMENTS, N.plainText(c))));
}

// Grade 6: how a sign in a melody is played.
//
// The ornament most easily taken for each, for a wrong answer with its pattern. A trill
// and a mordent differ only in how long they go on, so neither stands in for the other.
const MISTAKEN_FOR = {
  trill: ["turn", "inverted turn"], turn: ["trill", "upper mordent"], "inverted turn": ["trill", "lower mordent"],
  "upper mordent": ["turn"], "lower mordent": ["inverted turn"],
  acciaccatura: ["appoggiatura"], appoggiatura: ["acciaccatura"], "grace notes": ["slow grace notes"],
};
const REALISED = [...ORNAMENTS, INVERTED_TURN];

// A note beside the main one a semitone out: a tone away it is brought nearer, and a
// semitone away it is taken further.
function besideMain(main, step, sig) {
  const own = M.stepInKey(main, step, sig);
  const isTone = Math.abs(M.spelledToMidi(own) - M.spelledToMidi(main)) === 2;
  return { step, isTone, by: isTone ? -step : step };
}

// One way to play a sign, { o, flip, slip }, as notes with their values: `flip` goes to
// the other side of the main note, and `slip` alters the notes on one side of it.
function wayToPlay({ o, flip, slip }, main, sig) {
  return o.shape.map((step, i) => {
    const n = M.stepInKey(main, flip ? -step : step, sig);
    const by = slip && step === slip.step ? slip.by * (flip ? -1 : 1) : 0;
    return { ...(by ? altered(n, by) : n), ...WRITTEN_OUT[o.name][i] };
  });
}

const SIGN_SHARE = 0.5;
const SLIP_SHARE = 0.35;
// What is asked about one note of a melody: { printed, options, played }, with `printed`
// the side of the main note whose accidental goes with the sign, if any, and `played` the
// right notes. Null where the wrong answers don't come out different, need a double sharp
// or flat, or put a note beside itself under another name. On the key note of a minor key
// a raised 7th could well be played, so an unprinted accidental is not offered as wrong.
function realisations(rng, { o, main, sig, isTonicOfMinor }, draw) {
  const sides = [...new Set(o.shape.filter((step) => Math.abs(step) === 1))].map((step) => besideMain(main, step, sig));
  const isSign = !!o.sign.ornament;
  const tones = sides.filter((x) => x.isTone);
  const side = pick(rng, tones.length ? tones : sides);
  const printed = isSign && side.isTone && rng.bool(SIGN_SHARE) ? side : null;
  const right = { o, flip: false, slip: printed };

  const flip = { note: `This ${/turn$/.test(o.name) ? "starts on" : "goes to"} the wrong side of the main note.`, change: (way) => ({ ...way, flip: true }) };
  const slip = { note: printed ? "The small sign printed with the ornament changes one of these notes." : "The note beside the main one is not as written.",
    change: (way) => ({ ...way, slip: printed ? null : side }) };
  const other = pick(rng, MISTAKEN_FOR[o.name]);
  const mistaken = named(REALISED, other) || { ...o, name: other };
  const pattern = { note: o.plural ? "The small notes are quicker than this, and leave the main note most of its value." : `This is how ${oneOf(mistaken)} would be played.`,
    change: (way) => ({ ...way, o: isSign ? mistaken : { ...mistaken, shape: o.shape } }) };
  const pair = printed || (!isTonicOfMinor && rng.bool(SLIP_SHARE)) ? [pick(rng, [flip, pattern]), slip] : [flip, pattern];
  const play = (way) => wayToPlay(way, main, sig);
  const isWritable = (n) => Math.abs(n.accidental) < 2 && (n.letter === main.letter || M.spelledToMidi(n) !== M.spelledToMidi(main));
  const options = crossedStaves(rng, pair.map((fault) => [fault]), right, (way) => (play(way).every(isWritable) ? draw(play(way)) : null));
  return options.length ? { printed, options, played: play(right) } : null;
}

function howKnown({ sign }, beside, where) {
  if (beside) return `The small sign ${where} the ornament's own makes the note ${where} ${M.spelledName(beside)}.`;
  if (sign.ornament) return "The notes beside the main one follow the key signature.";
  if (sign.several) return "The small notes are played as they are written, as quickly as they fit.";
  return sign.slash ? "The stroke means the small note is over almost at once." : "With no stroke, the small note takes half of the main note's value.";
}

function realiseOrnamentQuestion(rng) {
  const { key, mode, label: k } = pickScopeKey(rng, 6);
  const sig = M.keySignature(key, mode);
  const tonic = placeFrom([M.parseSpelled(key, 4)], M.spelled("E", 0, 4))[0];
  const o = drawOrnament(rng, REALISED);
  const onStave = (bar) => ({ clef: "treble", keySignature: sig, accidentals: "bar", timeSignature: "3/4", ...bar });
  const { melody, at, asking } = drawUntil(() => {
    const notes = hostMelody(rng, tonic, sig);
    const place = rng.int(0, 2);
    const draw = (played) => {
      const bar = notes.slice(0, 3).flatMap((n, i) => (i === place ? played : [{ ...n, duration: "q" }]));
      return onStave({ notes: bar, beams: RM.barBeams({ timeSignature: "3/4", events: bar, barlines: [] }) });
    };
    return { melody: notes, at: place, asking: realisations(rng, { o, main: notes[place], sig, isTonicOfMinor: mode === "minor" && notes[place].letter === tonic.letter }, draw) };
  }, (x) => x.asking);
  const { printed, options, played } = asking;
  const main = melody[at];
  const beside = printed && altered(M.stepInKey(main, printed.step, sig), printed.by);
  const where = printed && (printed.step > 0 ? "above" : "below");
  const signed = { ...withSign(o, main, sig), ...(printed && { ornamentSigns: { [where]: beside.accidental } }) };
  const spec = onStave({ notes: melody.map((n, i) => ({ ...(i === at ? signed : n), duration: HOST_RHYTHM[i] })), barlines: [2], endBar: "final" });
  return staveChoices(rng, {
    ...asked(`In <b>${k}</b>, how is the first bar of this melody played?`, spec),
    explanation: `The sign is for ${oneOf(o)}: ${o.desc}. On ${M.spelledName(main)} that is ${noteList(played)}. ${howKnown(o, beside, where)}`,
    audio: () => audio.events(staffSound.soundOf(options[0].spec)),
    meta: { about: [o.name] },
  }, options);
}

// Each grade's list is shared between callers, so it is frozen.
function byGrade(list, keep) {
  const cache = new Map();
  return (lvl) => {
    if (!cache.has(lvl)) cache.set(lvl, Object.freeze(list.filter((x) => keep(x.lvl, lvl))));
    return cache.get(lvl);
  };
}
const upToGrade = (list) => byGrade(list, (x, lvl) => x <= lvl);
const termsUpTo = upToGrade(TERMS);
const termsAt = byGrade(TERMS, (x, lvl) => x === lvl);
const share = (a, b) => a.some((g) => b.includes(g));
const groupsOf = kept((t) => [].concat(t.same || []));
const synonyms = (a, b) => a === b || a.meaning === b.meaning || share(groupsOf(a), groupsOf(b));
const reachOf = (t) => groupsOf(t).concat(t.near || []);
// Whether two terms are too close for either to be called wrong for the other
// without its exact meaning to compare.
const overlaps = (a, b) => synonyms(a, b) || share(reachOf(a), reachOf(b));

// Closest relatives first: French tempo words beside French tempo words.
function relatedTerms(t, pool) {
  const others = pool.filter((x) => !synonyms(x, t));
  return [
    others.filter((x) => x.cat === t.cat && x.lang === t.lang),
    others.filter((x) => x.cat === t.cat),
    others.filter((x) => x.lang === t.lang),
    others,
  ];
}

// What a question on a term or sign tests, for meta.about. The two lists can
// hold one thing under both headings ("Fermata (pause)" and "pause
// (fermata)"), and two terms can share a meaning.
const nameKeys = (name) => name.toLowerCase().replace(" hairpin", "").split(/[(),]/).map((x) => x.trim()).filter(Boolean);
const termSubjects = (t) => [...nameKeys(t.term), t.meaning];
// What a question on a term practised, for core/encore.js: the word, and the
// effect a listener would hear if it has one.
const practisedTerm = (t) => ({ term: { names: nameKeys(t.term), meaning: t.meaning, cat: t.cat }, ...t.effect });
const signSubjects = (x) => [...nameKeys(x.name), x.meaning];

// How a term appears on a score: the abbreviation or dynamic letters where
// there are some, and expression words in lower case.
function writtenForm(t) {
  if (t.written) return t.written;
  const m = /^(.*?) \((.+)\)$/.exec(t.term);
  let word = t.term;
  if (m) {
    if (N.isDynamicLetters(m[1])) return m[1];
    const abbreviation = m[2].split(", ")[0];
    word = /\.$/.test(abbreviation) ? abbreviation : m[1];
  }
  return t.cat === "tempo" ? word : word[0].toLowerCase() + word.slice(1);
}

const termName = (t) => `<b>${N.dynamicMarks(t.term)}</b>`;
// Only for an explanation: beside a question, the sign would do in place of the word.
const termLabel = (t) => `${termName(t)}${t.glyph && N.dynamicMarks(t.term) === t.term ? ` ${N.glyphBeside(t.glyph)}` : ""} (${LANG_NAME[t.lang]})`;
const termIs = (t) => `${termName(t)} means <b>${t.meaning}</b>.`;
const termNote = (pool) => (c) => termIs(pool.find((x) => x.term === c));
const termExplain = (t) => `${termLabel(t)} means <b>${t.meaning}</b>. ${t.note}`;

function termMeaningQuestion(rng, t, pool) {
  return withNotes({
    prompt: `What does ${termName(t)} (${t.lang}) mean?`,
    choices: tieredChoices(rng, t.meaning, relatedTerms(t, pool).map((tier) => tier.map((x) => x.meaning))),
    answer: t.meaning,
    explanation: termExplain(t),
    meta: { about: termSubjects(t), practised: practisedTerm(t) },
  }, (c) => `That is what ${termName(pool.find((x) => x.meaning === c))} means.`);
}

function meaningTermQuestion(rng, t, pool) {
  return withNotes({
    prompt: `Which term means <b>${t.meaning}</b>?`,
    choices: tieredChoices(rng, t.term, relatedTerms(t, pool).map((tier) => tier.map((x) => x.term))),
    answer: t.term,
    explanation: termExplain(t),
    meta: { about: termSubjects(t), practised: practisedTerm(t) },
  }, termNote(pool));
}

// A short phrase with the term written where a player would meet it:
// dynamics below the stave, words above.
const CONTEXT_CATS = ["tempo", "tempochange", "dynamics", "articulation", "technique", "expression"];
function termInContextQuestion(rng, t, pool) {
  const notes = phrase(rng, 4);
  const mark = writtenForm(t);
  notes[0] = Object.assign({}, notes[0], t.cat === "dynamics" ? { dynamic: mark } : { text: mark });
  const spec = { clef: "treble", timeSignature: "4/4", notes };
  const q = termMeaningQuestion(rng, t, pool);
  return Object.assign(q, {
    ...asked(`How should this passage be played?`, spec),
    explanation: termExplain(t) + (mark.toLowerCase() === t.term.toLowerCase() ? "" : ` On a score it appears as ${ended(`<i>${mark}</i>`)}`),
  });
}

const RANKS = {
  pace: { low: "slowest", high: "fastest", order: "From slow to fast" },
  loud: { low: "quietest", high: "loudest", order: "From quiet to loud" },
};

// "Which is the slowest?": four terms of four different ranks.
function extremeQuestion(rng, pool, key) {
  const ranked = pool.filter((x) => x[key]);
  const byRank = new Map();
  rng.shuffle(ranked).forEach((x) => { if (!byRank.has(x[key])) byRank.set(x[key], x); });
  if (byRank.size < 4) return null;
  const options = rng.shuffle([...byRank.values()]).slice(0, 4).sort((a, b) => a[key] - b[key]);
  const low = rng.bool();
  const answer = low ? options[0] : options[options.length - 1];
  const word = low ? RANKS[key].low : RANKS[key].high;
  const order = RANKS[key].order + ": " + options.map((x) => `${termName(x)} (${x.meaning})`).join(", ") + ".";
  return withNotes({
    prompt: `Which of these is the <b>${word}</b>?`,
    choices: rng.shuffle(options.map((x) => x.term)),
    answer: answer.term,
    explanation: `${order} ${answer.note}`,
    meta: { about: termSubjects(answer), practised: practisedTerm(answer) },
  }, termNote(pool));
}

function termQuestion(rng, maxLvl) {
  const pool = termsUpTo(maxLvl);
  const roll = rng.next();
  if (roll < 0.15) {
    const q = extremeQuestion(rng, pool, rng.bool() ? "pace" : "loud");
    if (q) return q;
  }
  const t = pickAdded(rng, pool, termsAt(maxLvl));
  return aboutTerm(rng, t, pool, roll);
}

function aboutTerm(rng, t, pool, roll) {
  if (roll < 0.35 && CONTEXT_CATS.indexOf(t.cat) !== -1) return termInContextQuestion(rng, t, pool);
  if (roll < 0.65) return meaningTermQuestion(rng, t, pool);
  return termMeaningQuestion(rng, t, pool);
}

const signGlyphs = (s) => [].concat(s.glyph || []).map((g) => `${N.glyphBeside(g)} `).join("");
const theSign = (s) => `the ${signGlyphs(s)}<b>${s.name}</b>${/ sign$/.test(s.name) ? "" : " sign"}`;
const signIs = (s) => `${cap(theSign(s))} tells the player to ${s.meaning}.`;
const signLabel = (s) => `${signGlyphs(s)}<b>${cap(s.name)}</b>: ${s.meaning}. ${s.note}`;
const signsUpTo = upToGrade(SIGNS);
const signsAt = byGrade(SIGNS, (x, lvl) => x === lvl);

function slurOrTieQuestion(rng) {
  const slur = rng.bool();
  const spec = tieSpec(rng, slur);
  const s = SIGNS.find((x) => x.id === (slur ? "slur" : "tie"));
  const ask = "Is the curved line between the bars a tie or a slur?";
  return {
    ...asked(ask, spec),
    choices: ["a tie", "a slur"],
    answer: slur ? "a slur" : "a tie",
    explanation: `The two notes are ${slur ? "a step apart, so this is a <b>slur</b>" : "the same pitch, so this is a <b>tie</b>"}. ${s.note}`,
    ...ringing.ringed(ringing.found(slur ? "different notes, so a slur" : "the same note, so a tie", [ringing.columns(spec.barlines[0], spec.barlines[0] + 1)])),
    meta: { about: ["slur", "tie"], fact: signSubjects(s).join("; ") },
  };
}

function signQuestion(rng, maxLvl) {
  const pool = signsUpTo(maxLvl);
  const roll = rng.next();
  if (roll < 0.2) return slurOrTieQuestion(rng);
  return aboutSign(rng, pick(rng, pool), pool, roll);
}

// The signs that say the same as a time signature in numbers.
const METRE_SIGNS = { "4/4": "common", "2/2": "allabreve" };
// The ids of the other signs that a drawing of `s` has in it or says the same as.
const alsoShown = (s, spec) => [...(s.shows || []), METRE_SIGNS[spec.timeSignature]];

const hasChords = (spec) => (spec.notes || []).some(Array.isArray);
// A spec with a triad on each of its notes.
const onChords = (spec) => ({ ...spec, notes: spec.notes.map((n) => (Array.isArray(n) ? n
  : [n, ...[2, 4].map((up) => ({ ...diatonicShift(n, up), ...(n.duration && { duration: n.duration }) }))])) });

// Signs to choose from, each drawn in a phrase, none of which has the right one in it too
// or is a stronger form of it. Where the right one is drawn on chords they all are, so that
// the notes don't show which it is. That leaves out a tie, whose label names its notes,
// and an 8va, whose chords would rise into its line.
function signForMeaningQuestion(rng, s, pool) {
  const spec = s.spec(rng);
  const wrong = pool.map((x) => ({ x, spec: x.spec(rng), note: signIs(x) }))
    .filter((o) => o.x !== s && o.x.intensifies !== s.id && !alsoShown(o.x, o.spec).includes(s.id));
  const alike = !hasChords(spec) ? wrong
    : wrong.filter((o) => o.spec.notes && !o.spec.label && !o.spec.ottava).map((o) => ({ ...o, spec: onChords(o.spec) }));
  // Signs whose name repeats a word of the meaning go together, as up bow and down bow do.
  const echoes = alike.filter(({ x }) => givesAway.sharedWords(x.name, s.meaning).length);
  const q = staveChoices(rng, {
    prompt: `Which sign tells the player to <b>${s.meaning}</b>?`,
    explanation: signLabel(s),
    meta: { about: signSubjects(s) },
  }, [{ spec, note: "" }, ...rng.shuffle(echoes), ...rng.shuffle(alike)]);
  return { ...q, meta: { ...q.meta, answerName: s.name } };
}

function aboutSign(rng, s, pool, roll) {
  if (roll < 0.45) return signForMeaningQuestion(rng, s, pool);
  const spec = s.spec(rng);
  const shown = alsoShown(s, spec);
  const byName = roll < 0.7;
  const field = byName ? "name" : "meaning";
  const ask = byName ? "What is the sign marked on this music called?" : "What does the sign marked on this music tell the player?";
  return withNotes({
    ...asked(ask, spec),
    choices: choices(rng, s[field], pool.filter((x) => !shown.includes(x.id)).map((x) => x[field])),
    answer: s[field],
    explanation: signLabel(s),
    meta: { about: signSubjects(s) },
  }, (c) => {
    const x = pool.find((other) => other[field] === c);
    return byName ? signIs(x) : `That is what ${theSign(x)} tells the player.`;
  });
}
const soundOf = (inst) => inst.sound || FAMILY_SOUND[inst.family];
const SOUNDS = [...new Set(INSTRUMENTS.map(soundOf))];
const aside = (inst) => (inst.note ? " " + inst.note : "");
const inFamily = (inst) => FAMILIES.includes(inst.family);
const familyIs = (family) => `In the <b>${family}</b> family, ${FAMILY_WHY[family]}.`;
const FAMILY_RULE = "A family is defined by <i>how</i> it makes its sound, not its shape or material";
const unlike = (sound) => SOUNDS.filter((s) => !LIKE_SOUNDS.some((group) => group.includes(sound) && group.includes(s)));
const TENOR_CLEF_USERS = INSTRUMENTS.filter((i) => i.upper);
const TREBLE_CLEF_READERS = INSTRUMENTS.filter((i) => i.clef === "treble").map((i) => i.name);
const CLEF_READERS = INSTRUMENTS.filter((i) => i.clef);
const TWO_STAVE = INSTRUMENTS.filter((i) => i.staves);
const clefNamed = (clef) => N.nameWithGlyph(`${clef} clef`);
const readsClef = (c) => `The <b>${c}</b> normally ${agree(c, "reads", "read")} the ${named(INSTRUMENTS, c).clef} clef.`;
function instrumentClefQuestion(rng) {
  const r = rng.next();
  if (r < 0.2) {
    const inst = pick(rng, TENOR_CLEF_USERS);
    return withNotes({
      prompt: `Which of these instruments regularly switches to the <b>${clefNamed("tenor")}</b> for its higher notes?`,
      choices: choices(rng, inst.name, TREBLE_CLEF_READERS),
      answer: inst.name,
      explanation: `The <b>${inst.name}</b> normally reads the ${inst.clef} clef and moves to the tenor clef (a C clef with middle C on the fourth line) for higher passages, so they stay on the stave instead of climbing a ladder of ledger lines. The ${andList(TENOR_CLEF_USERS.map((i) => i.name))} all do this; the other choices already read the treble clef.`,
      meta: { about: [inst.name], fact: `${inst.name} upper clef` },
    }, readsClef);
  }
  if (r < 0.4) {
    const inst = pick(rng, TWO_STAVE);
    return withNotes({
      prompt: `Which of these instruments normally reads from <b>two staves</b>, treble ${N.glyphBeside("treble clef")} and bass ${N.glyphBeside("bass clef")}, joined by a brace?`,
      choices: choices(rng, inst.name, CLEF_READERS.map((i) => i.name)),
      answer: inst.name,
      explanation: `The <b>${inst.name}</b> covers too wide a range for one clef, so its part sits on two staves joined by a brace: the treble clef above, the bass clef below. The ${andList(TWO_STAVE.map((i) => i.name))} all read this way; the other choices each read one clef.${aside(inst)}`,
      meta: { about: [inst.name], fact: `${inst.name} staves` },
    }, readsClef);
  }
  return usualClefQuestion(rng, 5);
}
// The other clef an instrument uses, for a grade that has it.
const upperClef = (grade, inst) => (SCOPE[grade].clefs.includes(inst.upper) ? inst.upper : null);
// Only the viola reads the alto clef, so that clef is asked about less than the others.
const ALTO_SHARE = 0.2;
function usualReader(rng, pool) {
  const alto = rng.bool(ALTO_SHARE);
  return pickByAnswer(rng, pool.filter((i) => (i.clef === "alto") === alto), (i) => i.clef);
}
// The clef an instrument normally reads, or an instrument that normally reads a clef.
function usualClefQuestion(rng, grade) {
  // The double bass would match the name of its clef.
  const pool = CLEF_READERS.filter((i) => i.lvl <= grade && !i.name.includes(i.clef));
  const inst = usualReader(rng, pool);
  const upper = upperClef(grade, inst);
  const shared = {
    explanation: `Music for the ${inst.name} is written in the <b>${inst.clef} clef</b>: ${CLEF_WHY[inst.clef]}.${upper ? ` Its higher passages switch to the ${upper} clef.` : ""} Each instrument uses the clef that keeps its usual range on the stave.`,
    meta: { about: [inst.name], fact: `${inst.name} clef`, ...revision(grade, inst) },
  };
  if (rng.bool()) {
    return withNotes({
      prompt: `Which of these instruments normally reads the <b>${clefNamed(inst.clef)}</b>?`,
      choices: choices(rng, inst.name, pool.filter((i) => i.clef !== inst.clef).map((i) => i.name)),
      answer: inst.name,
      ...shared,
    }, readsClef);
  }
  return withNotes({
    prompt: `Which clef is music for the <b>${inst.name}</b> normally written in?`,
    choices: choices(rng, inst.clef, SCOPE[grade].clefs).map((clef) => `${clef} clef`),
    answer: `${inst.clef} clef`,
    ...shared,
  }, (c) => {
    const why = CLEF_WHY[c.replace(" clef", "")];
    return why && `${cap(c)}: ${why}.`;
  });
}
function instrumentSoundQuestion(rng) {
  // The set is drawn before the answer, and any of it can be right, so that it does not show which is.
  const sounds = rng.shuffle([...SOUNDS]).reduce((set, sound) => (set.length < 4 && set.every((x) => unlike(x).includes(sound)) ? [...set, sound] : set), []);
  const inst = pickByAnswer(rng, INSTRUMENTS.filter((i) => sounds.includes(soundOf(i))), soundOf);
  const saxophone = inst.family === "woodwind" ? ": the metal saxophone is woodwind because it uses a reed" : "";
  const family = inFamily(inst) ? `, which places it in the ${inst.family} family. ${FAMILY_RULE}${saxophone}` : "";
  return withNotes({
    prompt: `How is the sound of the <b>${inst.name}</b> produced?`,
    choices: sounds,
    answer: soundOf(inst),
    explanation: `The ${inst.name} ${agree(inst.name, "sounds", "sound")} by <b>${soundOf(inst)}</b>${family}.${aside(inst)}`,
    meta: { about: [inst.name], fact: `${inst.name} sound` },
  }, (c) => {
    const { name } = INSTRUMENTS.find((x) => soundOf(x) === c);
    return `That is how the <b>${name}</b> ${agree(name, "makes its", "make their")} sound.`;
  });
}

const PERCUSSION = INSTRUMENTS.filter((i) => i.pitch);
// Definite or indefinite pitch, from the percussion of grades up to maxLvl.
function percussionPitchQuestion(rng, maxLvl) {
  const pool = PERCUSSION.filter((i) => i.lvl <= maxLvl);
  const inst = pickByAnswer(rng, pool, (i) => i.pitch);
  const why = `The <b>${inst.name}</b> ${agree(inst.name, "is", "are")} of <b>${inst.pitch} pitch</b>: ${PITCH_WHY[inst.pitch]}.${aside(inst)}`;
  if (rng.bool()) {
    return {
      prompt: `Are the sounds of the <b>${inst.name}</b> of definite or indefinite pitch?`,
      choices: ["definite pitch", "indefinite pitch"],
      answer: `${inst.pitch} pitch`,
      explanation: why,
      meta: { about: [inst.name], fact: `${inst.name} pitch`, ...revision(maxLvl, inst) },
    };
  }
  return withNotes({
    prompt: `Which of these percussion instruments plays sounds of <b>${inst.pitch} pitch</b>?`,
    choices: choices(rng, inst.name, pool.filter((i) => i.pitch !== inst.pitch).map((i) => i.name)),
    answer: inst.name,
    explanation: `${why} The other choices are of ${inst.pitch === "definite" ? "indefinite" : "definite"} pitch.`,
    meta: { about: [inst.name], fact: `${inst.name} pitch`, ...revision(maxLvl, inst) },
  }, (c) => `The <b>${c}</b> ${agree(c, "is", "are")} of ${named(pool, c).pitch} pitch.`);
}

const TRANSPOSING = INSTRUMENTS.filter((i) => i.transposes);
const AT_PITCH = INSTRUMENTS.filter((i) => !i.transposes && !i.octave && i.family !== "percussion");
function transposingQuestion(rng) {
  const inst = pick(rng, TRANSPOSING);
  return withNotes({
    prompt: `Which of these is a <b>transposing</b> instrument, whose written notes sound at a different pitch?`,
    choices: choices(rng, inst.name, AT_PITCH.map((i) => i.name)),
    answer: inst.name,
    explanation: `The <b>${inst.name}</b> transposes: ${inst.transposes}. Its part is written so that the same written note always takes the same fingering. The other choices sound the notes as written.${aside(inst)}`,
    meta: { about: [inst.name], fact: `${inst.name} transposes` },
  }, (c) => `The <b>${c}</b> sounds its notes as written.`);
}

const FAMILY_MEMBERS = INSTRUMENTS.filter(inFamily);
// Marks a Grade 5 question on an instrument Grade 4 already covers.
const revision = (grade, inst) => (grade > 4 && inst.lvl <= 4 ? { revises: true } : {});
function instrumentFamilyQuestion(rng) {
  const inst = pickByAnswer(rng, FAMILY_MEMBERS, (i) => i.family);
  return withNotes({
    prompt: `What is the family of the <b>${inst.name}</b>?`,
    choices: choices(rng, inst.family, FAMILIES),
    answer: inst.family,
    explanation: `The ${inst.name} ${agree(inst.name, "is", "are")} in the <b>${inst.family}</b> family: ${FAMILY_WHY[inst.family]}. ${FAMILY_RULE}.${aside(inst)}`,
    meta: { about: [inst.name], fact: `${inst.name} family`, ...revision(5, inst) },
  }, familyIs);
}

const voiceOrder = (list) => "From highest to lowest: " + list.map((v) => v.name).join(", ") + ".";
const voiceIs = (c) => `The <b>${c}</b> is the ${named(VOICES, c).note}.`;
const VOICE_PLACES = ["highest", "second highest", "second lowest", "lowest"];
function voiceQuestion(rng) {
  if (rng.bool()) {
    const four = rng.shuffle(VOICES).slice(0, 4).sort((a, b) => VOICES.indexOf(a) - VOICES.indexOf(b));
    const place = rng.int(0, 3);
    const v = four[place];
    return withNotes({
      prompt: `Which of these voices is the <b>${VOICE_PLACES[place]}</b>?`,
      choices: rng.shuffle(four.map((x) => x.name)),
      answer: v.name,
      explanation: `${voiceOrder(four)} The <b>${v.name}</b> is the ${v.note}: ${v.why}.`,
      meta: { about: [v.name], fact: `${VOICE_PLACES[place]} of ${four.map((x) => x.name)}` },
    }, voiceIs);
  }
  const v = pick(rng, VOICES);
  return withNotes({
    prompt: `Which voice is the <b>${v.note}</b>?`,
    choices: choices(rng, v.name, VOICES.map((x) => x.name)),
    answer: v.name,
    explanation: `The <b>${v.name}</b> is the ${v.note} - ${v.why}. ${voiceOrder(VOICES)}`,
    meta: { about: [v.name], fact: `${v.name} range` },
  }, voiceIs);
}

// The Grade 4 instruments a single-staff passage can be written for.
// Percussion is left out: most of it is unpitched, so it has no clear highest
// or lowest member.
const PASSAGE_INSTRUMENTS = INSTRUMENTS.filter((i) => i.lvl === 4 && i.family !== "percussion");
const membersOf = (family) => PASSAGE_INSTRUMENTS.filter((i) => i.family === family).map((i) => i.name);

const PASSAGE_KINDS = {
  family: (rng, inst) => ({
    question: `Which family of instruments does the ${inst.name} belong to?`,
    fact: `${inst.name} family`,
    answer: inst.family,
    distractors: PASSAGE_INSTRUMENTS.map((i) => i.family),
    why: `The ${inst.name} is in the <b>${inst.family}</b> family: ${FAMILY_WHY[inst.family]}.`,
  }),
  relative: (rng, inst) => {
    const answer = pick(rng, membersOf(inst.family).filter((m) => m !== inst.name));
    return {
      question: `Which of these instruments belongs to the same family as the ${inst.name}?`,
      answer,
      distractors: PASSAGE_INSTRUMENTS.filter((i) => i.family !== inst.family).map((i) => i.name),
      why: `The ${inst.name} and the <b>${answer}</b> are both ${FAMILY_ADJECTIVE[inst.family]} instruments: ${FAMILY_WHY[inst.family]}. The other choices are in other families.`,
    };
  },
  outsider: (rng, inst) => {
    const other = pick(rng, PASSAGE_INSTRUMENTS.filter((i) => i.family !== inst.family));
    return {
      question: `Which of these instruments belongs to a different family from the ${inst.name}?`,
      answer: other.name,
      distractors: membersOf(inst.family).filter((m) => m !== inst.name),
      why: `The ${other.name} is ${aOrAn(FAMILY_ADJECTIVE[other.family])} ${FAMILY_ADJECTIVE[other.family]} instrument: ${FAMILY_WHY[other.family]}. The ${inst.name} is in the ${inst.family} family, with the ${andList(membersOf(inst.family).filter((m) => m !== inst.name))}.`,
    };
  },
  extreme: (rng, inst) => {
    const end = pick(rng, ["highest", "lowest"]);
    const adj = FAMILY_ADJECTIVE[inst.family];
    const extremes = FAMILY_EXTREMES[inst.family];
    return {
      question: `The ${inst.name} is ${aOrAn(adj)} ${adj} instrument. Which ${adj} instrument sounds <b>${end}</b>?`,
      answer: extremes[end],
      distractors: membersOf(inst.family),
      why: `Of the ${andList(membersOf(inst.family))}, the <b>${extremes[end]}</b> sounds ${end}: ${extremes.why}.`,
    };
  },
};

// One question about a passage's instrument: { question, answer, choices, why }.
function passageKindQuestion(rng, inst, kinds = Object.keys(PASSAGE_KINDS)) {
  const kind = PASSAGE_KINDS[pick(rng, kinds)](rng, inst);
  return Object.assign(kind, { choices: choices(rng, kind.answer, kind.distractors) });
}

// The passage sits around the middle of the instrument's usual clef, well
// inside its range.
function instrumentPassageQuestion(rng) {
  const inst = pick(rng, PASSAGE_INSTRUMENTS);
  const spec = { clef: inst.clef, notes: clefWalk(rng, inst.clef, 2, 3, 6).map(M.fromDiatonic), accidentals: "none" };
  const { question, answer, choices: list, why, fact = `${question} ${answer}` } = passageKindQuestion(rng, inst);
  const text = `This passage is for the <b>${inst.name}</b>. ${question}`;
  return withNotes({
    ...asked(text, spec),
    choices: list,
    answer,
    explanation: `<b>${cap(answer)}.</b> ${why}`,
    audio: () => audio.events(staffSound.soundOf(spec, inst.name)),
    meta: { about: [inst.name], fact },
  }, (c) => {
    if (FAMILIES.includes(c)) return familyIs(c);
    const { family } = named(INSTRUMENTS, c);
    const adjective = FAMILY_ADJECTIVE[family];
    if (family !== inst.family) return `The <b>${c}</b> is ${aOrAn(adjective)} ${adjective} instrument.`;
    const end = ["highest", "lowest"].find((e) => FAMILY_EXTREMES[family][e] === c);
    return `The <b>${c}</b> sounds ${end ? `<b>${end}</b>` : "neither highest nor lowest"} of the ${adjective} instruments here.`;
  });
}

function instrumentQuestion(rng) {
  const r = rng.next();
  if (r < 0.25) return instrumentSoundQuestion(rng);
  if (r < 0.44) return instrumentFamilyQuestion(rng);
  if (r < 0.63) return percussionPitchQuestion(rng, 5);
  if (r < 0.75) return transposingQuestion(rng);
  return voiceQuestion(rng);
}

const api = { drawOrnament, relatedTerms, termName, termIs, termExplain, soundOf, unlike, inFamily, revision, upperClef, usualClefQuestion, instrumentClefQuestion, PERCUSSION, membersOf, ornamentQuestion, ornamentSignQuestion, realiseOrnamentQuestion, synonyms, overlaps, termSubjects, practisedTerm, signSubjects, signGlyphs, clefNamed, termQuestion, signQuestion, aboutTerm, aboutSign,
  instrumentQuestion, instrumentPassageQuestion, percussionPitchQuestion, termMeaningQuestion, termsUpTo, termsAt, signsUpTo, signsAt,
  writtenForm, realise, withSign, passageKindQuestion, PASSAGE_INSTRUMENTS };

export default api;
