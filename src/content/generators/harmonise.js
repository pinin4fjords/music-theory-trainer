// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/harmonise.js - question generators for choosing the chords that go
 * with a melody, by name or as a bass with figures (Grade 6), and for figuring a bass that is given with one (Grade 7). The
 * Grade 7 melodies have suspensions, and some need the Neapolitan 6th or a diminished 7th.
 *
 * The harmony comes first: a progression that leads to a cadence, then a melody drawn over
 * it. So every melody has at least one good answer, which is shown as a model. Answers are
 * marked on the rules of harmony-check.js, so any chords that keep them are right.
 *
 * Each question takes the seeded rng and returns a fresh Question (see core/validate.js).
 */
import M from "../../music.js";
import N from "../../notation.js";
import curriculum from "../../core/curriculum-manifest.js";
import harmonyCheck from "../../harmony-check.js";
import partLayout from "../../part-layout.js";
import RM from "../../rhythm-model.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import chordsInKey from "../chords-in-key.js";
import melodyLines from "../melody-lines.js";

const { pick, drawUntil, staffBlock, melodic, keyPitches, withNotes, tieredChoices, stack, triadDegrees } = helpers;
const { pickScopeKey, keyLabel } = gradeScope;
const { figureFor, figureText, triadsIn } = chordsInKey;
const { sameName } = M;
const { SEVENTHS } = curriculum;
const { METRES, plan, degreeAt, onStaff, linesOver, pickLine, values } = melodyLines;

// --- Chords ---------------------------------------------------------------------

// The 7th above the tonic falls to the 6th degree, so a minor key takes it from the key signature.
const seventhOf = (key, mode, degree) => (degree === 1 && mode === "minor" ? M.scale(key, "naturalMinor")[6] : M.seventh(key, mode, degree)[3]);

/** The chords to choose from in a key, as harmony-check.js takes them. */
function menuOf({ key, mode }, sevenths = SEVENTHS[6]) {
  return triadsIn(key, mode).filter(({ usual }) => usual).map(({ degree, roman, notes }) => {
    if (!sevenths[degree]) return { name: roman, degree, notes };
    const seventh = seventhOf(key, mode, degree);
    // A diminished triad with a minor 7th is half-diminished.
    const isHalf = roman.endsWith("°") && M.interval(notes[0], M.spelled(seventh.letter, seventh.accidental, notes[0].octave + 1)).quality === "minor";
    return { name: roman, degree, notes, seventh, sevenths: sevenths[degree], ...(isHalf && { seventhName: `${roman.slice(0, -1)}ø7` }) };
  });
}

const ALL_POSITIONS = [0, 1, 2, 3];
const NEAPOLITAN = "♭II";
const DIMINISHED_7TH = "vii°7";
const MOST_SIGNS = 1; // on one note, so that no chord needs a double flat

// The chords of Grade 7 with notes from outside the key: the Neapolitan 6th and, in a major key, the
// diminished 7th on the leading note, which a minor key has among its own 7th chords.
function chromaticIn({ key, mode }) {
  const tonic = M.parseSpelled(key, 4);
  return [
    { name: NEAPOLITAN, degree: 2, notes: M.chordTriad(M.transpose(tonic, 2, "minor"), "major"), positions: [1], chromatic: true },
    ...(mode === "major" ? [{ name: DIMINISHED_7TH, degree: 7, notes: stack(M.transpose(tonic, 7, "major"), [[3, "minor"], [5, "diminished"], [7, "diminished"]]), positions: ALL_POSITIONS, chromatic: true }] : []),
  ].filter(({ notes }) => notes.every((n) => Math.abs(n.accidental) <= MOST_SIGNS));
}
// The mediant of a minor key is left without its 7th, as the raised 7th makes it hard to use.
const sevenths7 = (mode) => (mode === "major" ? SEVENTHS[7] : { ...SEVENTHS[7], 3: undefined });

const isChromatic = (code) => /^[ND]/.test(code);
// The diminished 7th on the leading note, as a pick without its position: a chord of its own in a major key,
// and the 7th chord on the leading note in a minor one.
function diminishedIn(menu) {
  if (menu.some((c) => c.name === DIMINISHED_7TH)) return { name: DIMINISHED_7TH, seventh: false };
  const own = menu.find((c) => c.degree === 7 && c.name.endsWith("°") && c.seventh && !c.seventhName);
  return own && { name: own.name, seventh: true };
}
// Whether a key has no such chord to offer.
const lacks = (menu, code) => (code[0] === "N" && !menu.some((c) => c.name === NEAPOLITAN)) || (code[0] === "D" && !diminishedIn(menu));

// A chord as degree and position, "5" or "2b", with a 7th in "57c". "N" is the Neapolitan chord and "D" the
// diminished 7th on the leading note.
const pickOf = (menu, code) => {
  const [, degree, seventh, letter] = /^(\d|N|D)(7?)([bcd]?)$/.exec(code);
  if (degree === "N") return { name: NEAPOLITAN, inversion: M.POSITION_LETTER.indexOf(letter), seventh: false };
  if (degree === "D") return { ...diminishedIn(menu), inversion: M.POSITION_LETTER.indexOf(letter) };
  // A minor key has two triads on the 7th degree, of which this is the one on the leading note.
  const name = menu.filter((c) => !c.chromatic && c.degree === Number(degree)).find((c, _, all) => all.length === 1 || c.name.endsWith("°")).name;
  return { name, inversion: M.POSITION_LETTER.indexOf(letter), seventh: !!seventh };
};

// Where each chord may lead.
const NEXT = {
  1: ["1b", "4", "5", "6", "2b", "5b", "7b", "57c"], "1b": ["4", "2b", "5", "7b", "57c"], "1c": ["5", "57"],
  2: ["5", "57", "5b"], "2b": ["5", "57", "1c"], "27b": ["5", "1c"], 3: ["6", "4"], 4: ["5", "57", "1", "1c", "2b"],
  5: ["1", "6", "57d", "1b"], "5b": ["1"], 57: ["1", "6"], "57c": ["1", "1b"], "57d": ["1b"], 6: ["4", "2b", "27b", "2", "3"], "7b": ["1", "1b"],
};
const NEXT_7 = {
  ...NEXT, 1: [...NEXT[1], "17d", "47"], "17d": ["6", "4b"], "4b": ["5", "57"], 47: ["5", "57"], 27: ["5", "57"], "27c": ["57d", "5"], 6: [...NEXT[6], "67", "67d"], 67: ["2b", "27", "27b"], "67d": ["4", "2b"],
  2: [...NEXT[2], "27d"], "27d": ["5b", "57b"], "57b": ["1"], 4: [...NEXT[4], "27b"], "1b": [...NEXT["1b"], "27", "47"],
};
const NEXT_CHROMATIC = {
  ...NEXT_7, 1: [...NEXT_7[1], "Nb", "D", "Db"], "1b": [...NEXT_7["1b"], "Nb", "Db", "Dc"], 4: [...NEXT_7[4], "Nb", "Dc"], 6: [...NEXT_7[6], "Nb"],
  Nb: ["5", "57", "1c"], D: ["1"], Db: ["1b", "1"], Dc: ["1b"],
};
// A minor key's supertonic triad is diminished, so it is kept to first inversion.
const codesIn = (mode, next = NEXT) => Object.keys(next).filter((code) => mode === "major" || code !== "2");
const CLOSES = [["5", "1"], ["57", "1"], ["57", "1"], ["4", "1"]];
const PAUSES = [["2b", "5"], ["1", "5"], ["4", "5"], ["1c", "5"], ["5", "6"]];

// A chord for each of `count` slots, ending as one of `ends`, or null if the way there is blocked.
function progression(rng, count, ends, next = NEXT) {
  const [last, end] = pick(rng, ends);
  const codes = ["1"];
  while (codes.length < count - 2) codes.push(pick(rng, next[codes[codes.length - 1]]));
  return next[codes[codes.length - 1]].includes(last) && next[last].includes(end) ? [...codes, last, end] : null;
}

// --- Melody -------------------------------------------------------------------------

const KEY_NOTE = 1;
const LEADING_NOTE = 7;

// The degrees of the scale that a chord has for a melody, those of them it lowers a semitone, and for a chord
// from outside the key the one that marks it out, which the melody ends on and then takes down.
function soundsOf(code, mode) {
  if (code[0] === "N") return { degrees: [2, 4, 6], lowered: mode === "major" ? [2, 6] : [2], mark: 2, falls: [1, 2] };
  if (code[0] === "D") return { degrees: [7, 2, 4, 6], lowered: mode === "major" ? [6] : [], mark: 6, falls: [1] };
  return { degrees: triadDegrees(Number(code[0])), lowered: [] };
}

// The suspensions a triad may take, by its position: the figure of the note they fall to, and which note of
// the triad that is, from the root up.
const SUSPENSIONS = [{ inversion: 0, member: 1, falls: 3 }, { inversion: 0, member: 0, falls: 8 }, { inversion: 1, member: 0, falls: 6 }]
  .map((s) => ({ ...s, name: `${s.falls + 1}-${s.falls}` }));

// The suspensions a melody could have over slot `i`, each with the degree it holds over from the chord before.
function suspensionsAt(slots, codes, i) {
  const [, root, letter] = /^(\d)(b?)$/.exec(codes[i]) || [];
  if (!root || !i || slots[i].rhythm.length < 2 || isChromatic(codes[i - 1])) return [];
  return SUSPENSIONS.filter(({ inversion }) => inversion === (letter ? 1 : 0))
    .map(({ name, member }) => ({ at: i, name, degree: degreeAt(Number(root) + 2 * member) }))
    .filter(({ degree }) => triadDegrees(Number(codes[i - 1][0])).includes(degree));
}

// Sings each slot over its chord, or gives null where nothing will do. `held` has, by slot, the suspension there,
// with the degree it keeps from the slot before, and `pitchOf(step, code)` the note a chord makes of a step.
function sing(rng, slots, codes, { inRange, leap }, start, { mode, held, pitchOf }) {
  const sung = [start, start];
  const lines = [];
  for (const [i, { weak }] of slots.entries()) {
    const last = sung[sung.length - 1];
    const { degrees, mark } = soundsOf(codes[i], mode);
    const before = i > 0 && soundsOf(codes[i - 1], mode);
    const rises = i > 0 && ["5", "D"].includes(codes[i - 1][0]) && codes[i][0] === "1" && degreeAt(last) === LEADING_NOTE;
    const isLast = i === slots.length - 1;
    const kept = held[i] ? [last] : [];
    const sings = (line) => {
      const pitches = [pitchOf(last, codes[i - 1] || codes[i]), ...line.map((step) => pitchOf(step, codes[i]))];
      return pitches.every((n, k) => !k || sameName(pitches[k - 1], n) || melodic(pitches[k - 1], n));
    };
    const options = linesOver({ chord: degrees, weak: (mark ? weak.map(() => false) : weak).slice(kept.length) }, [...sung, ...kept], { inRange, leap })
      .map((line) => [...kept, ...line])
      .filter((line) => (!rises || line[0] === last + 1) && (!isLast || degreeAt(line[0]) === KEY_NOTE)
        && (!kept.length || line[1] === last - 1)
        && (!mark || (degreeAt(line[line.length - 1]) === mark && sings(line)))
        && (!before || !before.mark || before.falls.includes(last - line[0]))
        && (!held[i + 1] || (degreeAt(line[line.length - 1]) === held[i + 1].degree && inRange(line[line.length - 1] - 1))));
    if (!options.length) return null;
    const line = pickLine(rng, options, last);
    lines.push(line);
    sung.push(...line);
  }
  return lines;
}

const CHROMATIC_SHARE = 0.4; // of the basses to figure, how many need a chord from outside the key

/**
 * A melody of one or two four-bar phrases, with chords that suit it:
 * { home, timeSignature, slots, picks, codes, spec }. `spec` is what harmony-check.js marks by. From Grade 7
 * it has the bass and the figures to choose from, the melody has a suspension or two, and some have a
 * chord from outside the key.
 * With `isFeatured`, one chord of the key, `wanted`, is chosen first and used between the
 * first and the last.
 */
function compose(rng, phrases, { isFeatured = false, grade = 6 } = {}) {
  const isFigured = grade > 6;
  const { key, mode } = pickScopeKey(rng, 6);
  const wanted = isFeatured && pick(rng, codesIn(mode));
  const home = { key, mode };
  const menu = isFigured ? [...menuOf(home, sevenths7(mode)), ...chromaticIn(home)] : menuOf(home);
  const hasChromatic = isFigured && rng.bool(CHROMATIC_SHARE) && Object.keys(NEXT_CHROMATIC).some((code) => isChromatic(code) && !lacks(menu, code));
  const next = hasChromatic ? NEXT_CHROMATIC : isFigured ? NEXT_7 : NEXT;
  const sig = M.keySignature(key, mode);
  const timeSignature = pick(rng, Object.keys(METRES));
  const tonic = M.parseSpelled(key, 4);
  const pitches = keyPitches(key, mode);
  const noteAt = (step) => pitches.at(M.diatonic(tonic) + step);
  const inRange = onStaff(tonic);
  const limits = { inRange, leap: (a, b) => a === b || melodic(noteAt(a), noteAt(b)) };
  const pitchOf = (step, code) => (soundsOf(code, mode).lowered.includes(degreeAt(step)) ? helpers.altered(noteAt(step), -1) : noteAt(step));
  const drawn = drawUntil(() => {
    const parts = Array.from({ length: phrases }, (_, p) => plan(rng, timeSignature, p * 4));
    const codes = parts.map((slots, p) => progression(rng, slots.length, p === phrases - 1 ? CLOSES : PAUSES, next));
    if (codes.some((list) => !list)) return null;
    const chords = codes.flat();
    if (!chords.every((code) => codesIn(mode, next).includes(code) && !lacks(menu, code)) || (wanted && !chords.slice(1, -1).includes(wanted))) return null;
    if (hasChromatic && !chords.some(isChromatic)) return null;
    const places = parts.flat();
    // A suspension holds a note of the key signature, as its figures carry no sign for it.
    const open = isFigured ? places.flatMap((_, i) => suspensionsAt(places, chords, i))
      .filter(({ degree }) => M.inKeySignature(sig, noteAt(degree - 1))) : [];
    if (isFigured && !open.length) return null;
    const first = open.length ? [pick(rng, open)] : [];
    const apart = open.filter(({ at }) => first.every((one) => Math.abs(one.at - at) > 1));
    const suspended = Object.fromEntries([...first, ...(apart.length && rng.bool() ? [pick(rng, apart)] : [])].map((one) => [one.at, one]));
    const start = pick(rng, [-3, 0, 2, 4].filter((step) => inRange(step)));
    const lines = sing(rng, places, chords, limits, start, { mode, pitchOf, held: suspended });
    if (!lines || !lines.flat().some((step) => degreeAt(step) === 3)) return null;
    const slots = places.map(({ rhythm, weak: _weak, ...slot }, i) => ({ ...slot, notes: lines[i].map((step, k) => ({ ...pitchOf(step, chords[i]), ...rhythm[k] })) }));
    const picks = chords.map((code, i) => ({ ...pickOf(menu, code), ...(suspended[i] && { suspension: suspended[i].name }) }));
    const ends = parts.map((_, p) => parts.slice(0, p + 1).flat().length - 1);
    const named = { check: "harmony", menu, slots, ends, given: [] };
    const spec = isFigured ? withBass({ home, spec: named, picks }) : named;
    return harmonyCheck.diagnose(spec, picks).length ? null : { slots, picks, codes: chords, spec };
  }, Boolean, 20000);
  return { home, timeSignature, wanted, ...drawn };
}

// --- Showing one -----------------------------------------------------------------------

const BARS_IN_LINE = 2;
const MOST_NOTES = 10;

/** A melody with chords under it, "?" where `hide(i)`, as the systems to print. */
function shown(tune, hide = (_i) => false) {
  const { home, slots, picks, spec } = tune;
  const sig = M.keySignature(home.key, home.mode);
  const bass = harmonyCheck.placeBass(spec, picks);
  const counts = slots.reduce((sum, { notes }) => sum + notes.length, 0) / ((slots[slots.length - 1].bar + 1) / 4);
  return partLayout.underMelody(tune, bass.map((n, i) => (hide(i) ? { gap: true } : n)), {
    bars: counts > MOST_NOTES ? BARS_IN_LINE : 4,
    texts: picks.map((p, i) => (hide(i) ? "?" : harmonyCheck.labelOf({ ...p, suspension: undefined }, spec.menu))),
    figures: picks.map((p, i) => (hide(i) ? [] : (harmonyCheck.optionOf(spec, p, i) || { figures: figureFor(harmonyCheck.notesOf(spec.menu, p), p.inversion, sig) }).figures)),
  }).map((system) => system.spec);
}

// The melody with a bass and the rest of each chord between them, for listening to.
const INNER_FLOOR = M.spelled("C", 0, 3);
// The two lengths a bass note divides into, where the note held over it falls in another part.
const SPLITS = { w: "h h", "h.": "h q", h: "q q", "q.": "q 8", q: "8 8" };
const COMPOUND_SPLITS = { ...SPLITS, "h.": "q. q." };
function soundOf({ slots, spec, timeSignature }, picks) {
  const bass = harmonyCheck.placeBass(spec, picks);
  const low = slots.map(({ duration, dots }, i) => (bass[i] ? { ...bass[i], duration, dots } : { gap: true, duration, dots }));
  const chord = (notes, { duration, dots }) => notes.map((n, k) => (k ? n : { ...n, duration, dots }));
  const inner = slots.flatMap((slot, i) => {
    if (!picks[i]) return [{ gap: true, duration: slot.duration, dots: slot.dots }];
    const notes = harmonyCheck.notesOf(spec.menu, picks[i]).slice(1);
    // The bass stays the lowest, or the chord would sound in another position.
    const floor = M.diatonic(bass[i]) > M.diatonic(INNER_FLOOR) ? bass[i] : INNER_FLOOR;
    const placed = (list) => list.flatMap((n) => helpers.placeFrom([n], floor));
    const { held, to } = harmonyCheck.optionOf(spec, picks[i], i) || {};
    if (!held) return [chord(placed(notes), slot)];
    const others = placed(notes.filter((n) => !sameName(n, to)));
    // A suspension in the melody needs no other part to make it.
    if (sameName(slot.notes[0], held)) return [chord(others, slot)];
    const [early, late] = values((RM.metre(timeSignature).compound ? COMPOUND_SPLITS : SPLITS)[slot.length]);
    // The held note sounds a step above the note it falls to.
    const [resolved] = placed([to]);
    const kept = M.spelled(held.letter, held.accidental, M.fromDiatonic(M.diatonic(resolved) + 1).octave);
    return [chord([kept, ...others], early), chord([resolved, ...others], late)];
  });
  return staffSound.soundOf({ staves: [{ notes: slots.flatMap(({ notes }) => notes) }, { notes: inner }, { notes: low }] });
}
const melodyAlone = ({ slots }) => audio.events(staffSound.soundOf({ notes: slots.flatMap(({ notes }) => notes) }));

const numerals = (picks, menu) => picks.map((p) => harmonyCheck.labelOf(p, menu)).join(" - ");
const inWords = ({ slots, timeSignature }) => slots.map(({ notes, bar }, i) => `Chord ${i + 1}, bar ${bar + 1}: ${N.describe({ notes })}`).join(" ") + ` Time signature ${timeSignature}.`;

// --- Choosing chords for a melody ---------------------------------------------------------

const TO_FINISH = 3;
const EITHER_WAY = "Name the chords, or write a bass with figures.";

function writing(rng, phrases, ask, isGiven = (_i, _count) => false) {
  const tune = compose(rng, phrases);
  const { home, timeSignature, slots, picks, spec } = tune;
  const k = keyLabel(home);
  const given = helpers.indicesWhere(slots, (_, i) => isGiven(i, slots.length));
  const check = { ...spec, given, figuring: figuringOf(spec.menu, home) };
  const words = ask(k);
  const start = picks.map((p, i) => (given.includes(i) ? p : null));
  return {
    prompt: words,
    a11yText: M.spokenAccidentals(`${helpers.plain(words)} ${inWords(tune)}${given.length ? ` The first chords are ${numerals(picks.slice(0, given.length), spec.menu)}.` : ""}`),
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: `These chords are one good answer of many: <b>${numerals(picks, spec.menu)}</b>.${shown(tune).map(staffBlock).join("")}`,
    audio: () => (given.length ? audio.events(soundOf(tune, start)) : melodyAlone(tune)),
    meta: home,
    buildTask: {
      check,
      clef: "treble",
      timeSignature,
      harmony: { home, timeSignature, spec: check, picks: start, label: `Harmonising a melody in ${k}` },
      piano: false,
      playLabel: "Hear it with your chords",
      playAttempt: (model) => audio.events(soundOf({ ...tune, spec: harmonyCheck.specFor(check, model) }, model.picks)),
      answerText: `any that keep the rules, named or as a figured bass, such as ${numerals(picks, spec.menu)}`,
    },
  };
}

const cadenceQuestion = (rng) => writing(rng, 1, (k) => `This melody is in <b>${k}</b>. Choose the <b>last three chords</b>, so that it leads to a cadence. ${EITHER_WAY}`,
  (i, count) => i < count - TO_FINISH);
const phraseQuestion = (rng) => writing(rng, 1, (k) => `This melody is in <b>${k}</b>. Choose a <b>chord for each place</b>, to make a good accompaniment that ends with a cadence. ${EITHER_WAY}`);
const melodyQuestion = (rng) => writing(rng, 2, (k) => `This eight-bar melody is in <b>${k}</b>. Choose a <b>chord for each place</b>, with a cadence at the end of each four-bar phrase. ${EITHER_WAY}`);

// --- Figuring a bass -----------------------------------------------------------------------

const RICH = 2; // how many 7th chords there are at least, besides the last V7

// A plain triad's figures with a suspension over it: the fall, as "4-3", in place of the figure it falls to.
function suspendedOver(entry, plain, sig) {
  const quality = M.triadQuality(entry.notes);
  const { inversion } = plain.pick;
  if (!["major", "minor", ...(inversion ? ["diminished"] : [])].includes(quality)) return [];
  return SUSPENSIONS.filter((s) => s.inversion === inversion).flatMap(({ name, member, falls }) => {
    const to = entry.notes[member];
    const held = M.stepInKey(to, 1, sig);
    if (!melodic(to, held)) return [];
    // A sign with no number is the 3rd's.
    const isOwn = (row) => row.startsWith(String(falls)) || (falls === 3 && !/\d/.test(row));
    const sign = (plain.figures.find(isOwn) || "").replace(/\d/, "");
    return [{ pick: { ...plain.pick, suspension: name }, figures: [`${name}${sign}`, ...plain.figures.filter((row) => !isOwn(row))], held, to }];
  });
}

// Every chord of a menu with its bass note and figures, plainest first.
function figuringOf(menu, home) {
  const sig = M.keySignature(home.key, home.mode);
  return allPicks(menu).map((chosen) => {
    const notes = harmonyCheck.notesOf(menu, chosen);
    return { pick: chosen, low: notes[0], figures: figureFor(notes, chosen.inversion, sig) };
  }).sort((a, b) => Number(a.pick.seventh) - Number(b.pick.seventh) || a.pick.inversion - b.pick.inversion);
}

// A tune's spec with its bass given, and every chord that can stand on each bass note, plainest first. After
// the first, a triad may have a suspension too.
function withBass({ home, spec: asked, picks }) {
  const bass = harmonyCheck.placeBass(asked, picks);
  const { menu } = asked;
  const sig = M.keySignature(home.key, home.mode);
  const figuring = figuringOf(menu, home);
  const figures = bass.map((low, i) => harmonyCheck.figuresOver({ figuring }, low).flatMap(({ low: _low, ...plain }) => {
    const entry = menu.find((c) => c.name === plain.pick.name);
    return [plain, ...(i && !plain.pick.seventh && !entry.chromatic ? suspendedOver(entry, plain, sig) : [])];
  }).sort((a, b) => Number(!!a.held) - Number(!!b.held)));
  return { ...asked, bass, figures };
}

// What to notice in the model answer: each suspension, and each chord from outside the key.
function pointsOf({ codes, slots, picks, spec }) {
  const name = M.spelledName;
  return picks.flatMap((chosen, i) => {
    const { held, to } = harmonyCheck.optionOf(spec, chosen, i);
    if (held) return [`At chord ${i + 1} the melody holds ${name(held)} over the new bass note, then falls to ${name(to)}: a <b>${chosen.suspension}</b> suspension.`];
    if (!isChromatic(codes[i])) return [];
    const notes = harmonyCheck.notesOf(spec.menu, chosen).map((n) => name(n)).join("-");
    const marked = name(slots[i].notes[slots[i].notes.length - 1]);
    return [codes[i][0] === "N" ? `Chord ${i + 1} is the <b>Neapolitan 6th</b>, ${notes}: no chord of the key has the melody's ${marked}.`
      : `Chord ${i + 1} is the <b>diminished 7th</b> on the leading note, ${notes}, whose 7th, ${marked}, falls a step in the melody.`];
  });
}

function figuringQuestion(rng) {
  const tune = drawUntil(() => compose(rng, 2, { grade: 7 }), ({ picks, spec: { figures, ...rest } }) => picks.filter(({ seventh }, i) => seventh && i < picks.length - 2).length >= RICH
    // A bass that would do with no figures has nothing to ask.
    && !harmonyCheck.check({ ...rest, figures }, { picks: figures.map(([plainest]) => plainest.pick) }).correct);
  const { home, timeSignature, slots, picks, spec } = tune;
  const { bass, menu } = spec;
  const k = keyLabel(home);
  const low = bass.map((n, i) => ({ ...n, duration: slots[i].duration, dots: slots[i].dots }));
  const ask = `Here are a melody and its bass in <b>${k}</b>. Add <b>figures</b> to the bass, to show a chord for each bass note that fits the melody and leads to a cadence at the end of each phrase. Figures joined by a dash, such as 4-3, are a suspension.`;
  return {
    prompt: ask,
    a11yText: M.spokenAccidentals(`${helpers.plain(ask)} ${inWords(tune)} The bass: ${N.describe({ clef: "bass", notes: low })}`),
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: `These figures are one good answer. They stand for <b>${numerals(picks, menu)}</b>. ${pointsOf(tune).join(" ")}${shown(tune).map(staffBlock).join("")}`,
    audio: () => audio.events(staffSound.soundOf({ staves: [{ notes: slots.flatMap(({ notes }) => notes) }, { notes: low }] })),
    meta: home,
    buildTask: {
      check: spec,
      clef: "treble",
      timeSignature,
      harmony: { home, timeSignature, spec, picks: picks.map(() => null), label: `Figuring a bass in ${k}` },
      piano: false,
      playLabel: "Hear it with your chords",
      playAttempt: ({ picks: chosen }) => audio.events(soundOf(tune, chosen)),
      answerText: `any that keep the rules, such as those for ${numerals(picks, menu)}`,
      untimed: true,
    },
  };
}

// --- One missing chord ------------------------------------------------------------------

/** Every chord of a menu in each position it may take, as picks. */
const allPicks = (menu) => menu.flatMap((entry) => [false, true].flatMap((seventh) => harmonyCheck.positionsOf(entry, seventh).map((inversion) => ({ name: entry.name, inversion, seventh }))));

function fitQuestion(rng) {
  // The answer comes first, so that every chord offered is as likely to be right.
  const tune = compose(rng, 1, { isFeatured: true });
  const { home, picks, spec, wanted } = tune;
  const labelOf = (chosen) => harmonyCheck.labelOf(chosen, spec.menu);
  const at = pick(rng, tune.codes.flatMap((code, i) => (code === wanted && i && i < picks.length - 1 ? [i] : [])));
  const wrong = new Map();
  allPicks(spec.menu).forEach((other) => {
    const faults = harmonyCheck.diagnose(spec, picks.map((p, i) => (i === at ? other : p))).filter(({ level }) => level === "error");
    if (faults.length) wrong.set(labelOf(other), faults);
  });
  const answer = labelOf(picks[at]);
  // Chords that are answers elsewhere, so that a wrong one is not wrong at sight.
  const common = codesIn(home.mode).map((code) => labelOf(pickOf(spec.menu, code))).filter((label) => wrong.has(label));
  const ask = `This melody is in <b>${keyLabel(home)}</b>. Which chord belongs at the question mark?`;
  const systems = shown(tune, (i) => i === at);
  const chord = harmonyCheck.notesOf(spec.menu, picks[at]);
  const figures = figureText(figureFor(chord, picks[at].inversion, M.keySignature(home.key, home.mode)));
  const over = [...new Set(tune.slots[at].notes.map((n) => M.spelledName(n)))];
  return withNotes({
    prompt: ask + systems.map(staffBlock).join(""),
    a11yText: M.spokenAccidentals(`${helpers.plain(ask)} ${inWords(tune)} The chords are ${picks.map((p, i) => (i === at ? "question mark" : labelOf(p))).join(", ")}.`),
    choices: tieredChoices(rng, answer, [common, [...wrong.keys()]]),
    answer,
    explanation: `<b>${answer}</b> is ${helpers.noteList(chord)}${figures ? `, figured ${figures}` : ""}. The melody has ${M.andList(over)} here. It goes well between ${labelOf(picks[at - 1])} and ${labelOf(picks[at + 1])}: <b>${numerals(picks, spec.menu)}</b>.${shown(tune).map(staffBlock).join("")}`,
    audio: () => audio.events(soundOf(tune, picks.map((p, i) => (i === at ? null : p)))),
    meta: home,
  }, (label) => `${harmonyCheck.explain(wrong.get(label)[0], at)}.`);
}

const api = { fitQuestion, cadenceQuestion, phraseQuestion, melodyQuestion, figuringQuestion, menuOf, chromaticIn, figuringOf, withBass, allPicks };

export default api;
