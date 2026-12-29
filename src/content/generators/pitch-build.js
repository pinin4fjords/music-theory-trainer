// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/pitch-build.js - constructed pitch drills.
 *
 * The learner writes pitches on a staff editor and src/staff-check.js grades
 * the result: a key signature sign by sign, a melody rewritten in another
 * clef or for a transposing instrument, a scale, a triad in a given position,
 * an enharmonic respelling. Each check marks the notes or signs that are
 * wrong once the answer is submitted; nothing is judged while it is built.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import buildTasks from "../build-tasks.js";
import gradeScope from "../grade-scope.js";
import helpers from "../helpers.js";
import rhythmBuild from "./rhythm-build.js";
import notationData from "../data/notation.js";
import notationGen from "./notation.js";

const { pick, pickAdded, pickByAnswer, centreOn, staffBlock, keyName, aOrAn, cap, sigOrder, keyPitches, melodic, keyWalk, settles, diatonicShift,
  melodicMinorWhy, harmonicChromatic, altered } = helpers;
const { buildQ, rhythmAudio, WITH_SIGN_CONTROLS } = buildTasks;
const { canRead, gradeNotes, sharedNotes, keyLabel, pickGradeKey, pickInScope, scopeChords, capitalNumeral, placeInAClef } = gradeScope;
const { composeBar, flatten } = rhythmBuild;
const { ENHARM } = notationData;
const { ledgerPlace, ledgerWords, ledgerExplanation, BLACK_KEY_SKIPS, G5_TRANSPOSERS } = notationGen;
const SCOPE = curriculum.WRITTEN_SCOPE;

const noteText = M.spelledNoteName;
const octaveShift = (n, octaves) => Object.assign({}, n, { octave: n.octave + octaves });

// Where every editable note starts, so each must be placed.
function middleNote(clef, sig) { return M.noteInKey(N.middleLine(clef), sig); }

// --- Write the key signature ---------------------------------------------

// How the signs of a signature lie on the staff in a clef, or "" for a single sign.
function signPattern({ type, count }, clef) {
  if (Math.abs(count) < 2) return "";
  if (type === "flat") return "Flats make the same zigzag in every clef: up a 4th, then down a 5th.";
  if (clef === "tenor") return "In the tenor clef sharps start low, then go up a 5th and down a 4th by turns.";
  return "In the treble, alto and bass clefs sharps make the same zigzag: down a 4th, then up a 5th, with a second 4th down from D♯ to A♯.";
}

// Each grade asks for what it adds: Grade 3 its keys in treble and bass,
// Grade 4 any of its keys in the alto clef or its new keys in the others,
// Grade 5 the same with the tenor clef. Keys lean toward the new ones.
function keySignatureBuildQuestion(rng, grade) {
  const { clefs, added } = SCOPE[grade];
  const newClef = grade > 3 ? added.clefs[0] : null;
  const clef = newClef && rng.bool() ? newClef : pick(rng, clefs.filter((c) => c !== newClef));
  const onlyAdded = newClef && clef !== newClef;
  const { key, mode, label } = pickGradeKey(rng, grade, (k) => M.keySignature(k.key, k.mode).count !== 0
    && (!onlyAdded || added[`${k.mode}Keys`].includes(k.key)));
  const sig = M.keySignature(key, mode);
  const target = N.keySignatureNotes(sig, clef);
  const order = (sig.type === "sharp" ? M.SHARP_ORDER : M.FLAT_ORDER).join(" ");
  return buildQ({
    clef,
    prompt: `Write the <b>key signature</b> of <b>${label}</b> in the <b>${clef} clef</b>. Add each sign with the ♯ or ♭ button (or the # and b keys), then move it to its line or space with ↑ ↓.`,
    a11yText: `Write the key signature of ${label} in the ${clef} clef. Add each sign with the sharp or flat button, or the # and b keys, then move it with the up and down arrows.`,
    columns: [],
    editableCols: [],
    tools: ["keysig"],
    piano: false,
    answerText: `${M.sigCount(sig)}: ${target.map(M.spelledName).join(", ")}`,
    check: { check: "signature", target, label, pattern: signPattern(sig, clef) },
    meta: { about: [label] },
    explanation: `${label} has <b>${M.sigCount(sig)}</b>. ${cap(sig.type)}s are always written in the same order (${order}). ${signPattern(sig, clef)}`
      + staffBlock({ clef, keySignature: sig }),
  });
}

// --- Melodies --------------------------------------------------------------

// Beat patterns for melodies: a crotchet twice as often as two quavers.
const MELODY_PATTERNS = [[["q"]], [["8"], ["8"]], [["q"]]];
const MELODY_REACH = 4;

// The next-note function for a melody held between diatonic steps `low` and
// `high`: steps and small leaps, starting on a note of the tonic triad (any
// five neighbouring letters hold one).
function spanWalk(rng, pitches, [low, high]) {
  const steps = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  let d = pick(rng, steps.filter((s) => [1, 3, 5].includes(pitches.degree(s))));
  return () => {
    const out = pitches.at(d);
    d = pick(rng, steps.filter((s) => s !== d && Math.abs(s - d) <= 2 && melodic(out, pitches.at(s))));
    return out;
  };
}

// A short melody in a key: a bar of 4/4 or 3/4 (or two of 2/4) whose notes
// walk by steps and small leaps, starting on a note of the tonic triad,
// never more than MELODY_REACH steps from `centre` (a diatonic step), and
// settling in the key. One kept within `span` instead may not settle, as the
// key note or its 3rd can lie outside.
function keyMelody(rng, key, mode, centre, span) {
  const sig = M.keySignature(key, mode);
  const timeSignature = pick(rng, ["4/4", "3/4", "2/4"]);
  const bars = timeSignature === "2/4" ? 2 : 1;
  const pitches = keyPitches(key, mode);
  let flat, notes;
  do {
    const pitch = span ? spanWalk(rng, pitches, span) : keyWalk(rng, pitches, centre, MELODY_REACH);
    const groups = Array.from({ length: bars }, () => composeBar(rng, timeSignature, pitch, { rests: false, patterns: MELODY_PATTERNS, noLong: true }));
    flat = flatten(groups, timeSignature);
    notes = flat.events.map((e) => e.note);
  } while (!span && !settles(pitches, notes));
  return { sig, timeSignature, flat, notes };
}

// What a melody's staff and its editor share: clef, key, metre, bar lines.
function melodyFrame(clef, sig, melody) {
  const { flat, timeSignature } = melody;
  return { clef, keySignature: sig, timeSignature, barlines: flat.barlines, beams: flat.beams, endBar: "final" };
}

function melodySpec(clef, sig, melody, notes) {
  const events = melody.flat.events;
  return Object.assign(melodyFrame(clef, sig, melody), {
    accidentals: "bar",
    notes: notes.map((n, i) => Object.assign({}, n, { duration: events[i].duration, dots: events[i].dots })),
  });
}

// The editor for writing `target` under the melody's rhythm.
function melodyTask(clef, sig, melody, target) {
  const start = middleNote(clef, sig);
  return Object.assign(melodyFrame(clef, sig, melody), {
    rhythm: melody.flat.events.map((e) => ({ duration: e.duration, dots: e.dots })),
    columns: target.map(() => [start]),
    editableCols: target.map((_, i) => i),
    target,
    check: { check: "notes", target },
  });
}

const MIDDLE_C = {
  treble: "one ledger line below the treble stave", bass: "one ledger line above the bass stave",
  alto: "the middle line of the alto clef", tenor: "the fourth line of the tenor clef",
};

const SHIFT_WORDS = { "-7": "an octave lower", 0: "at the same pitch", 7: "an octave higher" };

// Pairs of clefs further apart than this leave a melody little room that is read in both.
const MAX_REWRITE_GAP = 6;
// Where a melody may be centred for its grade to read all of it, before and after it moves
// `shift` steps, up to the ledger lines the grade sets.
function rewriteCentres(grade, from, to, shift) {
  const reads = (clef, centre) => canRead(grade, clef, [centre - MELODY_REACH, centre + MELODY_REACH].map((d) => M.fromDiatonic(d)));
  return [...new Set(gradeNotes(grade, from).all.map(M.diatonic))].filter((c) => reads(from, c) && reads(to, c + shift));
}

// The lowest and highest notes Grade 2 reads in both treble and bass.
const SAME_PITCH_SPAN = [0, -1].map((i) => M.diatonic(sharedNotes(2, "treble", "bass").at(i)));

// [from, to, octave shift in steps] for each rewrite a grade asks for: Grade
// 2 the same pitch between treble and bass, Grade 3 an octave between them,
// Grades 4 and 5 any rewrite involving the clef the grade adds.
function rewritePairs(grade) {
  if (grade === 2) return [["treble", "bass", 0], ["bass", "treble", 0]];
  const { clefs, added } = SCOPE[grade];
  const shifts = grade === 3 ? [-7, 7] : [-7, 0, 7];
  const pairs = [];
  clefs.forEach((from) => clefs.forEach((to) => shifts.forEach((shift) => {
    if (from === to) return;
    if (grade > 3 && !added.clefs.some((c) => c === from || c === to)) return;
    if (Math.abs(N.middleLine(from) - (N.middleLine(to) - shift)) > MAX_REWRITE_GAP) return;
    pairs.push([from, to, shift]);
  })));
  return pairs;
}

function rewriteMelodyQuestion(rng, grade) {
  const [from, to, shift] = pick(rng, rewritePairs(grade));
  const { key, mode, label } = pickGradeKey(rng, grade);
  const span = grade === 2 ? SAME_PITCH_SPAN : null;
  const melody = keyMelody(rng, key, mode, span ? null : pick(rng, rewriteCentres(grade, from, to, shift)), span);
  // A key is named only where the melody can settle in it.
  const inKey = (name) => (span ? "" : ` in ${name}`);
  const target = melody.notes.map((n) => octaveShift(n, shift / 7));
  const source = melodySpec(from, melody.sig, melody, melody.notes);
  const shiftWords = SHIFT_WORDS[shift];
  return buildQ(Object.assign(melodyTask(to, melody.sig, melody, target), {
    prompt: `Rewrite this melody${inKey(`<b>${label}</b>`)} in the <b>${to} clef</b>, <b>${shiftWords}</b>. The key signature is already there; place each note with ↑ ↓.` + staffBlock(source),
    a11yText: `Rewrite this melody${inKey(label)} in the ${to} clef, ${shiftWords}. Melody: ${N.describe(source)}`,
    explanation: `${shift ? "An octave transposition keeps every letter name and accidental; only the register moves" : "The pitches stay exactly the same; only the clef that names the lines changes"}. Middle C is the landmark: ${M.andList(SCOPE[grade].clefs.map((c) => MIDDLE_C[c]))}.`
      + staffBlock(melodySpec(to, melody.sig, melody, target)),
    audio: rhythmAudio(melody.flat, { notes: target }),
    meta: { key, mode },
  }));
}

// --- Transposing instruments ----------------------------------------------

// Every (instrument, concert key) whose written key has at most six sharps or flats, with no
// double sharp for the raised 7th of a minor key.
const TRANSPOSITIONS = G5_TRANSPOSERS.flatMap((inst) => ["major", "minor"].flatMap((mode) => SCOPE[5][`${mode}Keys`].flatMap((concertKey) => {
  const writtenKey = M.spelledName(M.transpose(M.parseSpelled(concertKey, 4), inst.number, inst.quality, 1), { unicode: false });
  let writtenSig;
  try { writtenSig = M.keySignature(writtenKey, mode); } catch { return []; }
  if (Math.abs(writtenSig.count) > 6 || [concertKey, writtenKey].some((key) => M.keyScale(key, mode).some((n) => Math.abs(n.accidental) > 1))) return [];
  return [{ inst, mode, concert: { key: concertKey, sig: M.keySignature(concertKey, mode) }, written: { key: writtenKey, sig: writtenSig } }];
})));

// `notes` with one, not the first or last, raised or lowered on its way to a neighbour a
// tone away, or as they were if none can be. `writable` says which notes may be written.
// A note alone on its letter stays, as it may be the 3rd that shows the mode.
function withChromaticNote(rng, notes, writable) {
  const places = notes.slice(1, -1).flatMap((n, k) => {
    const next = notes[k + 2];
    const step = M.diatonic(next) - M.diatonic(n);
    if (Math.abs(step) !== 1 || Math.abs(M.spelledToMidi(next) - M.spelledToMidi(n)) !== 2 || notes.filter((x) => x.letter === n.letter).length < 2) return [];
    const changed = altered(n, step);
    return writable(changed) && melodic(notes[k], changed) ? [{ at: k + 1, changed }] : [];
  });
  if (!places.length) return notes;
  const { at, changed } = pick(rng, places);
  return notes.map((n, i) => (i === at ? changed : n));
}

// A melody at concert pitch rewritten at the written pitch a transposing
// instrument reads (up by its interval), or the reverse. The new key
// signature is supplied.
function transposeMelodyQuestion(rng) {
  const { inst, mode, concert, written } = pickByAnswer(rng, TRANSPOSITIONS, (t) => t.mode);
  const toWritten = rng.bool();
  const [from, to] = toWritten ? [concert, written] : [written, concert];
  const drawn = keyMelody(rng, from.key, mode, pick(rng, rewriteCentres(5, "treble", "treble", (inst.number - 1) * (toWritten ? 1 : -1))));
  const move = (n) => M.transpose(n, inst.number, inst.quality, toWritten ? 1 : -1);
  const writable = (n) => [n, move(n)].every((x) => Math.abs(x.accidental) < 2);
  const melody = { ...drawn, notes: rng.bool() ? withChromaticNote(rng, drawn.notes, writable) : drawn.notes };
  const target = melody.notes.map(move);
  const outside = [...new Set(melody.notes.flatMap((n, i) => (M.noteInKey(M.diatonic(n), from.sig).accidental === n.accidental ? [] : [`${M.spelledName(n)} becomes ${M.spelledName(target[i])}`])))];
  const source = melodySpec("treble", from.sig, melody, melody.notes);
  const interval = `${aOrAn(inst.quality)} ${inst.quality} ${M.ordinal(inst.number)}`;
  const ask = toWritten
    ? `This melody is at concert pitch. Rewrite it at the <b>written pitch</b> for <b>${inst.name}</b>, which ${inst.blurb}.`
    : `This melody is written for <b>${inst.name}</b>, which ${inst.blurb}. Rewrite it at <b>concert pitch</b>.`;
  return buildQ(Object.assign(melodyTask("treble", to.sig, melody, target), {
    prompt: `${ask} The new key signature (${keyName(to.key)} ${mode}) is already there.` + staffBlock(source),
    a11yText: `${N.plainText(ask)} The new key signature, ${keyName(to.key)} ${mode}, is already there. Melody: ${N.describe(source)}`,
    explanation: `${cap(inst.name)} sounds ${interval} lower than written, so its part is written ${interval} <i>higher</i> than concert pitch. Every note moves by the same interval, letter names and all, and the key moves with it: ${keyName(from.key)} ${mode} becomes <b>${keyName(to.key)} ${mode}</b>.${outside.length ? ` A note outside the key moves by it too: ${M.andList(outside)}.` : ""}`
      + staffBlock(melodySpec("treble", to.sig, melody, target)),
    audio: rhythmAudio(melody.flat, { notes: toWritten ? melody.notes : target, player: inst.of }),
    meta: { transposingKey: inst.key },
  }));
}

// --- Scales ----------------------------------------------------------------

const STEP_WORD = { 1: "semitone", 2: "tone", 3: "tone-and-a-half" };
const SCALE_NAME = { major: "major", harmonicMinor: "harmonic minor", melodicMinor: "melodic minor" };

function scaleExplanation(type, descending, notes) {
  const going = (steps) => (descending ? [...steps].reverse() : steps);
  const lead = type === "melodicMinor"
    ? melodicMinorWhy(notes, descending)
    : `Going ${descending ? "down" : "up"}, a ${SCALE_NAME[type]} scale steps ${going(M.SCALE_STEPS[type]).map((s) => STEP_WORD[s]).join(", ")}, using every letter once.`;
  return `${lead} From ${M.spelledName(notes[0])} that gives <b>${notes.map(M.spelledName).join(" ")}</b>.`;
}

// One octave, up or down, written with accidentals rather than a key
// signature. The first note is given and the rest start on their letters, so
// the task is the sharps and flats; a scale with none would start solved. A mock
// paper asks for it `unaided`, with only the first note given.
function scaleBuildQuestion(rng, grade, types) {
  const type = pick(rng, types);
  const descending = rng.bool();
  const key = pickInScope(rng, grade, type === "major" ? "majorKeys" : "minorKeys", (k) => M.scaleInDirection(k, type, descending).some((n) => n.accidental));
  const clef = pick(rng, SCOPE[grade].clefs);
  const target = centreOn(M.scaleInDirection(key, type, descending), clef);
  const label = `${keyName(key)} ${SCALE_NAME[type]}`;
  const way = descending ? "descending" : "ascending";
  const opening = `Write one octave of the <b>${label}</b> scale, <b>${way}</b>, in the ${clef} clef. Use accidentals, not a key signature. The first note is given`;
  const spoken = `Write one octave of the ${label} scale, ${way}, in the ${clef} clef, using accidentals. The first note is given`;
  return buildQ({
    clef,
    unaided: {
      prompt: `${opening}. Set each of the others with ↑ ↓ and add any sharps or flats.`,
      a11yText: `${spoken}. Move each of the others to its line or space, and add sharps or flats ${WITH_SIGN_CONTROLS}.`,
      columns: target.map((_, i) => [i ? diatonicShift(target[0], 0) : target[0]]),
    },
    prompt: `${opening} and the others are on their letters; add the sharps or flats.`,
    a11yText: `${spoken} and the others are placed without accidentals; add sharps or flats ${WITH_SIGN_CONTROLS}.`,
    columns: target.map((n, i) => [i ? diatonicShift(n, 0) : n]),
    editableCols: target.map((_, i) => i).slice(1),
    target,
    check: { check: "notes", target },
    explanation: scaleExplanation(type, descending, target) + staffBlock({ clef, notes: target, accidentals: "all" }),
    audio: () => audio.sequence(target),
    meta: { about: [`${label} scale`], needs: [keyLabel({ key, mode: type === "major" ? "major" : "minor" })] },
  });
}

// --- Triads ----------------------------------------------------------------

function keySignsWhy(label, sig) {
  return sig.count ? `${label} has ${M.sigCount(sig)}: ${sigOrder(sig)}.` : `${label} has no sharps or flats.`;
}

// A triad on a degree of a key, in a given position, written with accidentals
// rather than a key signature, which would supply most of them: graded from
// the bottom note up, in any octave.
function triadBuildQuestion(rng, grade) {
  const { degrees, inversions } = scopeChords(grade);
  const { key, mode, label } = pickGradeKey(rng, grade);
  const degree = pick(rng, degrees);
  const inversion = pick(rng, inversions);
  const triad = M.triad(key, mode, degree, 0);
  const [root, third] = triad;
  const { clef, notes: target } = placeInAClef(rng, grade, M.triad(key, mode, degree, inversion));
  const numeral = capitalNumeral(degree);
  const position = M.CHORD_POSITIONS[inversion];
  const name = inversions.length === 1
    ? `the ${M.degreeName(degree)} triad (${numeral})`
    : `chord ${numeral}${position.letter} (${position.words})`;
  return buildQ({
    clef,
    prompt: `In <b>${label}</b>, write <b>${name}</b> in the ${clef} clef. Use accidentals, not a key signature. Add the notes, move each one to its line or space, then add any sharps or flats.`,
    a11yText: `In ${label}, write ${name} in the ${clef} clef, using accidentals, not a key signature. Add the notes, move each one to its line or space, then add any sharps or flats ${WITH_SIGN_CONTROLS}.`,
    columns: [[middleNote(clef, null)]],
    editableCols: [0],
    resizable: true,
    target,
    check: { check: "chord", target },
    answerText: target.map(M.spelledName).join(", ") + " from the bottom up",
    explanation: `${numeral} in ${label} is <b>${triad.map((n) => M.spelledName(n)).join(" - ")}</b>`
      + (inversion ? `; in ${position.words} its ${inversion === 1 ? "3rd" : "5th"}, <b>${M.spelledName(target[0])}</b>, is the lowest note.` : ", with the root at the bottom.")
      + ` ${keySignsWhy(label, M.keySignature(key, mode))}`
      + (mode === "minor" && degree === 5 ? ` The 3rd of the dominant is the raised 7th of the harmonic minor, so it is <b>${M.spelledName(third)}</b>, not ${M.spelledName(M.transpose(root, 3, "minor"))}.` : "")
      + staffBlock({ clef, notes: [target] }),
    audio: () => audio.chord(target),
    meta: { type: "chordBuild", numeral, inversion: position.letter, about: [`${label} ${M.degreeName(degree)} triad`], needs: [label] },
  });
}

// --- Ledger lines ----------------------------------------------------------

// Room to overshoot the furthest ledger-line notes by a few steps.
const LEDGER_RANGE = {
  treble: { minMidi: M.noteToMidi("A2"), maxMidi: M.noteToMidi("C7") },
  bass: { minMidi: M.noteToMidi("C1"), maxMidi: M.noteToMidi("E5") },
};

// Naming the side of the staff picks out one note: the only one of its letter that
// needs ledger lines there, within as many as the prompt allows.
function ledgerBuildQuestion(rng, grade) {
  const clef = pick(rng, SCOPE[grade].clefs);
  const { ledger, added } = gradeNotes(grade, clef);
  const target = [pickAdded(rng, ledger, added)];
  const { letter } = target[0];
  const { side } = ledgerPlace(target[0], clef);
  const most = ledgerWords(Math.max(...ledger.map((n) => ledgerPlace(n, clef).count)));
  return buildQ({
    clef,
    prompt: `Write the note <b>${letter}</b> ${side} the <b>${clef} staff</b>, using up to ${most}. Move the notehead with ↑ ↓: ledger lines are added as it leaves the staff.`,
    a11yText: `Write the note ${letter} ${side} the ${clef} staff, using up to ${most}, by moving the notehead with the up and down arrows.`,
    columns: [[middleNote(clef, null)]],
    editableCols: [0],
    range: LEDGER_RANGE[clef],
    allowAccidentals: false,
    target,
    check: { check: "notes", target },
    explanation: `${letter} ${side} the ${clef} staff is <b>${noteText(target[0])}</b>. ${ledgerExplanation(target[0], clef)}`
      + staffBlock({ clef, notes: target }),
    audio: () => audio.note(target[0]),
    meta: { about: [N.placeName(target[0], clef)] },
  });
}

// --- Accidentals -----------------------------------------------------------

const SIGN_NAME = { 1: "sharp", "-1": "flat" };

// Grade 1: write a note with a sharp or flat, or change the sign of a note later
// in a bar where that letter already has one: cancel it with a natural, or put it
// back after a natural.
function accidentalBuildQuestion(rng) {
  const clef = pick(rng, SCOPE[1].clefs);
  const pool = gradeNotes(1, clef).all;
  const acc = pick(rng, [1, -1]);
  const plain = pick(rng, pool.filter((n) => !BLACK_KEY_SKIPS[acc].includes(n.letter)));
  const { letter, octave } = plain;
  const marked = M.spelled(letter, acc, octave);
  const sign = SIGN_NAME[acc];
  if (rng.bool()) {
    return buildQ({
      clef,
      prompt: `Write <b>${M.spelledName(marked)}</b> on the <b>${clef} staff</b>, in any octave. Move the notehead with ↑ ↓ and add the ${sign} with its button (or the ${acc > 0 ? "S" : "F"} key).`,
      a11yText: `Write ${letter} ${sign} on the ${clef} staff, in any octave.`,
      columns: [[middleNote(clef, null)]],
      editableCols: [0],
      target: [marked],
      ignoreOctave: true,
      explanation: `A ${sign} goes just before the notehead, on the same line or space, and ${acc > 0 ? "raises" : "lowers"} the note by a semitone: <b>${M.spelledName(marked)}</b> is the black key just ${acc > 0 ? "above" : "below"} ${letter}.`
        + staffBlock({ clef, notes: [marked] }),
      audio: () => audio.note(marked),
      meta: { about: [N.placeName(marked, clef)] },
    });
  }
  const others = pool.filter((n) => n.letter !== letter);
  const notes = [marked, pick(rng, others), pick(rng, others)];
  const [now, wanted] = rng.bool() ? [marked, plain] : [plain, marked];
  const cancels = wanted === plain;
  const target = notes.concat([wanted]);
  const nameOf = (n) => (n === plain ? `${letter} natural` : `${letter} ${sign}`);
  return buildQ({
    clef,
    timeSignature: "4/4",
    rhythm: target.map(() => ({ duration: "q" })),
    endBar: "final",
    prompt: `Make the last note <b>${cap(nameOf(wanted))}</b>, not ${nameOf(now)}, with the ♯, ♮ and ♭ buttons (or the S, N and F keys).`,
    a11yText: `In this bar the first note is ${letter} ${sign}. Make the last note ${nameOf(wanted)}, not ${nameOf(now)}.`,
    columns: notes.concat([now]).map((n) => [n]),
    editableCols: [3],
    target,
    check: { check: "notes", target },
    explanation: (cancels
      ? `The ${sign} on the first ${letter} lasts until the bar line, so the last ${letter} would be ${M.spelledName(marked)} too. A natural sign cancels it for that note and the rest of the bar.`
      : `The ${sign} on the first ${letter} lasts until the bar line. With no natural sign to cancel it, the last ${letter} is ${M.spelledName(marked)} too, and needs no ${sign} of its own.`)
      + staffBlock({ clef, timeSignature: "4/4", notes: target, accidentals: "bar", endBar: "final" }),
    audio: () => audio.sequence(target),
    meta: { about: [N.placeName(wanted, clef)], shows: [-1, 0, 1].map((sign) => N.placeName({ letter, accidental: sign }, clef)) },
  });
}

// --- Chromatic scale -------------------------------------------------------

const CHROMATIC_TONICS = ["C", "D", "Eb", "E", "F", "G", "A", "Bb"];

// Grade 4: a chromatic scale written from a given note, graded by its rules
// rather than against one spelling. The notes are crotchets in one bar, so
// accidentals carry and naturals show as they would on paper.
function chromaticBuildQuestion(rng) {
  const { clef, notes: up } = placeInAClef(rng, 4, harmonicChromatic(M.parseSpelled(pick(rng, CHROMATIC_TONICS), 4)));
  const descending = rng.bool();
  const example = descending ? up.slice().reverse() : up;
  const tonic = example[0];
  const way = descending ? "descending" : "ascending";
  return buildQ({
    clef,
    rhythm: example.map(() => ({ duration: "q" })),
    prompt: `Write a <b>chromatic scale</b> ${way} for one octave from the note given, in the ${clef} clef. Set each of the others with ↑ ↓ and the accidental buttons (or the S, F and N keys).`,
    a11yText: `Write a chromatic scale ${way} for one octave from ${N.noteName(tonic)}, in the ${clef} clef. The first note is given.`,
    columns: example.map((_, i) => [i ? diatonicShift(tonic, 0) : tonic]),
    editableCols: example.map((_, i) => i).slice(1),
    target: example,
    check: { check: "chromatic", tonic, descending },
    answerText: `for example ${example.map(M.spelledName).join(" ")}`,
    explanation: `More than one spelling is right. Each note must be a semitone from the one before, every line and space in turn must have one or two notes, and the top and bottom notes share one spelling. One way that works:`
      + staffBlock({ clef, notes: example, accidentals: "bar" }),
    audio: () => audio.sequence(example, 0.3, 0.34),
    meta: { about: [`chromatic scale from ${M.spelledName(tonic)}`] },
  });
}

// --- Enharmonics -----------------------------------------------------------

// Either note of each pair may be given. `steps` is what the nearest other spelling
// needs: which way to move, and the accidental it takes there.
const ENHARM_SIDES = ENHARM.flatMap(({ a, b, why }) => [[a, b], [b, a]].map(([given, other]) => {
  const [from, to] = [given, other].map((name) => M.parseSpelled(name));
  const up = (M.LETTERS.indexOf(to.letter) - M.LETTERS.indexOf(from.letter) + 7) % 7 === 1;
  return { given, why, steps: `${up} ${to.accidental}` };
}));

function enharmonicBuildQuestion(rng) {
  const e = pickByAnswer(rng, ENHARM_SIDES, (side) => side.steps);
  const { clef, notes: [given] } = placeInAClef(rng, 4, [M.parseSpelled(e.given)]);
  const others = M.spellingsOf(M.spelledToMidi(given)).filter((n) => n.letter !== given.letter);
  return buildQ({
    clef,
    prompt: `Rewrite this note as an <b>enharmonic equivalent</b>: the same pitch with a different letter name. Move it to another line or space, then give it the accidental it needs.`,
    a11yText: `Rewrite ${M.spelledName(given, { unicode: false })}${given.octave} as an enharmonic equivalent: the same pitch with a different letter name.`,
    columns: [[given]],
    editableCols: [0],
    target: [others[0]],
    check: { check: "enharmonic", given },
    // Either would find another spelling for the learner.
    respell: false,
    piano: false,
    answerText: others.map(noteText).join(" or "),
    explanation: `${noteText(given)} sounds the same as <b>${others.map(noteText).join("</b> or <b>")}</b>: ${e.why}.`
      + staffBlock({ clef, notes: [given].concat(others), accidentals: "all" }),
    audio: () => audio.note(given),
    meta: { about: [`enharmonics of ${M.pitchClass(e.given)}`] },
  });
}

const api = { signPattern, SCALE_NAME,
  keySignatureBuildQuestion, rewriteMelodyQuestion, transposeMelodyQuestion, scaleBuildQuestion,
  triadBuildQuestion, enharmonicBuildQuestion, ledgerBuildQuestion, accidentalBuildQuestion, chromaticBuildQuestion,
  rewritePairs,
};

export default api;
