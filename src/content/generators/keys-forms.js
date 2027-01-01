// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/keys-forms.js - questions on keys and scales in the forms
 * a written exam sets them: signatures and scales to choose, correct or
 * complete, and melodies to find the key of.
 *
 * Each takes the seeded rng and a grade and draws on everything WRITTEN_SCOPE
 * gives that grade. content/exam-forms.js says which skills ask them.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import ringing from "../rings.js";
import notation from "./notation.js";
import pitchBuild from "./pitch-build.js";

const { pick, choices, crossedChanges, crossedStaves, misspelt, withNotes, staveChoices, asked, indicesWhere, nameWithSign, placeFrom, centreOn, diatonicShift, trueOrFalse, ORDINALS, notesAt, staffBlock, keyName, cap,
  sigCount, signsText, sigOrder, andList, keyPitches, keyWalk, settles } = helpers;
const { canRead, keyLabel, shownByScale, gradeKeys, sameKey, keysByScope, relativeKey, parallelKey, pickGradeKey, degreeOf } = gradeScope;
const { placeWords } = notation;
const { found: foundRings, near, ringed, on, columns } = ringing;
const { SCALE_NAME, signPattern } = pitchBuild;
const SCOPE = curriculum.WRITTEN_SCOPE;

const inMode = (mode) => ({ mode: m }) => !mode || m === mode;
// A minor melody has the raised 7th in it.
const raisedSeventh = (mode) => (mode === "minor" ? { restsOn: "keys.scale.construct.harmonic-minor" } : {});
const midi = M.spelledToMidi;

// --- Key signatures -------------------------------------------------------

function signSpec(clef, signs) {
  return { clef, signature: signs, label: `${cap(clef)} clef, signs for ${signs.map((n) => `${M.spelledName(n)} ${placeWords(n, clef)}`).join(", ")}.` };
}

// Which signature is this key's, written correctly for its clef?
function signatureChoiceQuestion(rng, grade, mode) {
  const { key, mode: m, label } = pickGradeKey(rng, grade, (k) => inMode(mode)(k) && M.keySignature(k.key, k.mode).count !== 0);
  const sig = M.keySignature(key, m);
  const { clefs } = SCOPE[grade];
  const clef = pick(rng, clefs);
  const ofCount = (count) => M.keySignature(Object.keys(M.MAJOR_SIGNATURES).find((k) => M.MAJOR_SIGNATURES[k] === count), "major");
  const size = Math.abs(sig.count);
  const moved = rng.int(0, size - 1);
  const inOtherOctave = (n) => M.spelled(n.letter, n.accidental, n.octave + (M.diatonic(n) > N.middleLine(clef) ? -1 : 1));
  const recount = (f, note) => ({ change: (s) => ({ ...s, count: f(s.count) }), note });
  const rearrange = (arrange, note) => ({ change: (s) => ({ ...s, arrange }), note });
  const otherKind = recount((c) => -c, "Decide first whether this key has sharps or flats.");
  const otherSize = [
    ...(size < 7 ? [recount((c) => c + Math.sign(c), "Count the signs: there is one too many.")] : []),
    ...(size > 1 ? [recount((c) => c - Math.sign(c), "Count the signs: there is one too few.")] : []),
  ];
  const badlyWritten = [
    rearrange((list) => list.map((n, i) => (i === moved ? inOtherOctave(n) : n)), "Check that each sign sits in its usual octave."),
    rearrange(([a, b, ...rest]) => (b ? [b, a, ...rest] : [a]), "Sharps and flats are always written in one fixed order."),
  ];
  // Badly written signatures rule themselves out, so half the time every choice is some key's.
  const axes = rng.bool() ? [[otherKind], otherSize] : [[otherKind, ...otherSize], badlyWritten];
  return staveChoices(rng, {
    prompt: `Which is the correctly written key signature of <b>${label}</b>?`,
    explanation: `${label} has <b>${sigCount(sig)}</b>: ${sigOrder(sig)}, always in that order and in the same places on the ${clef} clef. ${signPattern(sig, clef)}`,
    // One of the choices is the signature.
    meta: { key, mode: m, about: [label], shows: [label] },
  }, crossedStaves(rng, axes, { count: sig.count, arrange: (list) => list },
    ({ count, arrange }) => signSpec(clef, arrange(N.keySignatureNotes(ofCount(count), clef)))));
}

// `places` with some of them moved, each { from, to }.
const swapped = (places, moves) => places.map((p) => moves.find((m) => m.from === p)?.to ?? p).sort((a, b) => a - b);

// --- Accidentals in a melody ----------------------------------------------

// `right` and three wrong sets as large, so that size is no clue: one of `places`
// swapped for another, a second one, or both. At least two places must be free. A
// single place has nothing to cross, so it stands beside three others. Any other
// place in `right` is in every set.
function setsLike(rng, right, places) {
  const free = rng.shuffle(places.filter((i) => !right.includes(i)));
  const movable = right.filter((i) => places.includes(i));
  if (movable.length === 1) return [right, ...free.slice(0, 3).map((to) => swapped(right, [{ from: movable[0], to }]))];
  const [a, b] = rng.shuffle(movable).slice(0, 2).map((from, k) => ({ from, to: free[k] }));
  return crossedChanges(rng, a, b, (swaps) => swapped(right, swaps));
}

// `q` as a question that picks a set of notes from `places`; `slip(i)` hints at
// why note i was wrongly put in or left out.
function pickNotes(rng, q, right, places, slip) {
  const names = new Map(setsLike(rng, right, places).map((set) => [notesAt(set), set]));
  return withNotes({ ...q, choices: rng.shuffle([...names.keys()]), answer: notesAt(right) }, (c) => {
    const picked = names.get(c);
    return slip([...picked, ...right].find((i) => picked.includes(i) !== right.includes(i)));
  });
}

const MELODY_LENGTH = 8;
const TWO_BARS = { timeSignature: "4/4", barlines: [3], endBar: "final" };
// The last note is always the key note, and the key's name says whether that has
// a sign, so no choice may differ over it.
const PICKABLE = Array.from({ length: MELODY_LENGTH - 1 }, (_, i) => i);
const MOST_PICKED = PICKABLE.length - 2;
function someToPick(notes, test) {
  const count = PICKABLE.filter((i) => test(notes[i])).length;
  return count > 0 && count <= MOST_PICKED;
}
const { inKeySignature } = M;

// Two bars of a melody that settles in the key; notes with a sharp or flat are not
// repeated within a bar, since an accidental lasts for the rest of it.
function melodyIn(rng, { key, mode }, clef, keep) {
  const pitches = keyPitches(key, mode);
  const sig = M.keySignature(key, mode);
  const signed = (n) => n.accidental !== 0 || M.keyAccidental(sig, n.letter) !== 0;
  const repeatsSign = (bar) => { const places = bar.filter(signed).map(M.diatonic); return new Set(places).size < places.length; };
  let notes;
  do notes = Array.from({ length: MELODY_LENGTH }, keyWalk(rng, pitches, N.middleLine(clef), 5));
  while (!settles(pitches, notes) || repeatsSign(notes.slice(0, 4)) || repeatsSign(notes.slice(4)) || !keep(notes));
  return notes;
}

// A melody and which of its notes pass `test`. A place that passes is drawn first,
// since the raised 7th mostly comes just before the key note, and that place would
// otherwise nearly always be right. Not every key can fill every place, so another
// is drawn after a while.
const TRIES_AT_A_PLACE = 40;
function melodyToMark(rng, found, clef, test, keep = (_notes) => true) {
  let tries = 0;
  let at;
  const notes = melodyIn(rng, found, clef, (ns) => {
    if (tries++ % TRIES_AT_A_PLACE === 0) at = pick(rng, PICKABLE);
    return test(ns[at]) && keep(ns) && someToPick(ns, test);
  });
  // A melody starts on a note of the tonic triad, so its first note may never pass.
  const places = M.triad(found.key, found.mode, 1).some(test) ? PICKABLE : PICKABLE.slice(1);
  return { notes, right: indicesWhere(notes, test), places };
}

// With no key signature, which notes need a sharp or flat?
function accidentalsNeededQuestion(rng, grade, mode) {
  const found = pickGradeKey(rng, grade, (k) => inMode(mode)(k) && M.keyScale(k.key, k.mode).some((n) => n.accidental));
  const { key, mode: m, label } = found;
  const clef = pick(rng, SCOPE[grade].clefs);
  const { notes, right, places } = melodyToMark(rng, found, clef, (n) => n.accidental !== 0);
  const spec = { clef, ...TWO_BARS, notes: notes.map((n) => M.spelled(n.letter, 0, n.octave)) };
  const ask = `This melody should be in <b>${label}</b>, but its sharps or flats are missing. Which notes need one?`;
  return pickNotes(rng, {
    ...asked(ask, spec),
    explanation: `The scale of ${label} is ${M.keyScale(key, m).slice(0, 7).map((n) => M.spelledName(n)).join(" ")}, so the notes to change are ${andList(right.map((i) => `<b>${M.spelledName(notes[i])}</b>`))}.` + staffBlock({ clef, ...TWO_BARS, notes }),
    audio: () => audio.sequence(notes),
    ...ringed(foundRings("needs a sharp or flat", right.map((i) => [on(i)]))),
    meta: { key, mode: m, about: [label], ...raisedSeventh(m) },
  }, right, places, (i) => `Look again at ${notesAt([i])}, ${notes[i].letter}. Does the scale of ${label} change that letter?`);
}

// With the key signature there, which printed accidentals only repeat it? Set
// in minor keys, whose raised 7th does need its sign.
function accidentalsSpareQuestion(rng, grade) {
  const found = pickGradeKey(rng, grade, (k) => k.mode === "minor" && M.keySignature(k.key, k.mode).count !== 0);
  const { key, mode, label } = found;
  const sig = M.keySignature(key, mode);
  const clef = pick(rng, SCOPE[grade].clefs);
  const spare = (n) => n.accidental !== 0 && inKeySignature(sig, n);
  const { notes, right, places } = melodyToMark(rng, found, clef, spare, (ns) => ns.some((n) => !inKeySignature(sig, n)));
  const spec = { clef, keySignature: sig, ...TWO_BARS, notes, accidentals: "all" };
  const ask = `This melody is in <b>${label}</b>. Which notes have an accidental they do <b>not</b> need?`;
  return pickNotes(rng, {
    ...asked(ask, spec),
    explanation: `The key signature already gives ${sigOrder(sig)}, so an accidental that repeats one of those is not needed. The raised 7th, <b>${nameWithSign(M.keyScale(key, mode)[6])}</b>, does need its sign.` + staffBlock({ clef, keySignature: sig, ...TWO_BARS, notes }),
    audio: () => audio.sequence(notes),
    ...ringed(foundRings("accidental not needed", right.map((i) => [on(i)])),
      near("accidental needed", indicesWhere(notes, (n) => !inKeySignature(sig, n)).map((i) => [on(i)]))),
    meta: { key, mode, about: [label], ...raisedSeventh(mode) },
  }, right, places, (i) => (notes[i].accidental !== 0 || !inKeySignature(sig, notes[i])
    ? `Compare ${notesAt([i])}, ${nameWithSign(notes[i])}, with the key signature.`
    : `${cap(notesAt([i]))} has no accidental at all.`));
}

// --- The key of a melody ---------------------------------------------------

// Every letter and accidental a key's scales use.
const NOTES_IN_KEY = new Map();
function notesInKey({ key, mode }) {
  const id = `${key} ${mode}`;
  if (!NOTES_IN_KEY.has(id)) {
    const forms = mode === "major" ? ["major"] : ["naturalMinor", "harmonicMinor", "melodicMinorAsc"];
    NOTES_IN_KEY.set(id, new Set(forms.flatMap((form) => M.scale(key, form).map((n) => n.letter + n.accidental))));
  }
  return NOTES_IN_KEY.get(id);
}

// Four keys to choose from, some of them on the same key note. A melody in C major
// also fits A minor and D minor, which between their forms have all its notes, so
// keys like those are not offered together: only the minor one could be right.
const tellsApart = (a, b) => M.keyScale(a.key, a.mode).some((n) => !notesInKey(b).has(n.letter + n.accidental));
function melodyKeys(rng, grade) {
  const ordered = keysByScope(rng, grade, gradeKeys(grade));
  const [found] = ordered;
  const parallel = ordered.filter((k) => sameKey(k, parallelKey(found)));
  const list = [];
  for (const k of [found, ...parallel, ...ordered]) {
    if (list.length < 4 && list.every((other) => tellsApart(k, other) && tellsApart(other, k))) list.push(k);
  }
  return list;
}

// The melody with a bracket over each note that settles its key: the last, and every
// `telling` one, if any. The labels are the names that the explanation uses.
function markedMelody(spec, telling) {
  const last = spec.notes.length - 1;
  const told = telling ? indicesWhere(spec.notes, (n) => M.sameName(n, telling)) : [];
  return staffBlock({ ...spec, brackets: [...told.map((i) => [i, i, nameWithSign(telling)]), [last, last, M.spelledName(spec.notes[last])]] });
}

// The four keys are drawn before the one to ask for, and both before the melody,
// so that each is as likely.
function melodyKeyQuestion(rng, grade) {
  const clef = pick(rng, SCOPE[grade].clefs);
  const strayFrom = (k, notes) => notes.find((n) => !notesInKey(k).has(n.letter + n.accidental));
  // A straight run would print a scale that another question may ask for.
  const isRun = (ns) => [1, -1].some((by) => ns.slice(1).every((n, i) => M.diatonic(n) - M.diatonic(ns[i]) === by));
  const list = melodyKeys(rng, grade);
  const found = pick(rng, list);
  const pitches = keyPitches(found.key, found.mode);
  let notes;
  do {
    const next = keyWalk(rng, pitches, N.middleLine(clef), 5);
    notes = Array.from({ length: 7 }, next);
    // The key note nearest to where the melody has got to.
    notes.push(...placeFrom([M.parseSpelled(found.key, 4)], diatonicShift(notes[6], -3)));
  } while (!settles(pitches, notes) || isRun(notes) || !canRead(grade, clef, notes) || !list.every((k) => sameKey(k, found) || strayFrom(k, notes))
    || (found.mode === "minor" && !notes.some((n) => pitches.degree(M.diatonic(n)) === 7)));
  const { key, mode: m } = found;
  const label = keyLabel(found);
  const spec = { clef, notes, accidentals: "bar", ...TWO_BARS };
  const raised = m === "minor" ? M.keyScale(key, m)[6] : null;
  const byLabel = new Map(list.map((k) => [keyLabel(k), k]));
  return withNotes({
    ...asked("Which key is this melody in?", spec),
    choices: rng.shuffle(list.map(keyLabel)),
    answer: label,
    explanation: `Every note belongs to the scale of <b>${label}</b>${raised ? `, whose raised 7th is ${nameWithSign(raised)}` : ""}, and the melody ends on its key note, ${keyName(key)}.` + markedMelody(spec, raised),
    audio: () => audio.sequence(notes),
    meta: { key, mode: m, about: [label], ...raisedSeventh(m) },
  }, (c) => `<b>${c}</b> has no ${nameWithSign(strayFrom(byLabel.get(c), notes))}, and this melody does.`);
}

// A melody under its key signature, which two of the four choices have. Only its raised
// 7th and last note tell those two apart, so a major melody always has the note that
// its relative minor would raise. Where the grade has the keys, the second pair of
// relatives shares a key note with the first, or the last note alone would do.
function relativeKeyMelodyQuestion(rng, grade) {
  const known = gradeKeys(grade);
  const minors = keysByScope(rng, grade, known).filter((k) => k.mode === "minor" && known.some((other) => sameKey(other, relativeKey(k))));
  const shareKeyNote = (a, b) => sameKey(parallelKey(a), relativeKey(b)) || sameKey(parallelKey(b), relativeKey(a));
  const [first, ...others] = minors;
  const list = [first, others.find((k) => shareKeyNote(k, first)) || others[0]].flatMap((k) => [k, relativeKey(k)]);
  const found = pick(rng, list);
  const { key, mode } = found;
  const clef = pick(rng, SCOPE[grade].clefs);
  const partner = relativeKey(found);
  const [major, minor] = mode === "major" ? [found, partner] : [partner, found];
  const seventh = M.keyScale(minor.key, "minor")[6];
  const notes = melodyIn(rng, found, clef, (ns) => canRead(grade, clef, ns) && ns.some((n) => n.letter === seventh.letter));
  const label = keyLabel(found);
  const sig = M.keySignature(key, mode);
  const raised = nameWithSign(seventh);
  const fifth = M.keyScale(major.key, "major")[4];
  const unraised = nameWithSign(fifth);
  const { telling, evidence, slip } = mode === "minor"
    ? { telling: seventh, evidence: `${raised}, the raised 7th of ${label}`, slip: `has no ${raised}, and this melody does.` }
    : { telling: fifth, evidence: `${unraised}, which ${keyLabel(minor)} would raise to ${raised}`, slip: `would have ${raised}, its raised 7th, and end on ${keyName(minor.key)}.` };
  const byLabel = new Map(list.map((k) => [keyLabel(k), k]));
  const spec = { clef, keySignature: sig, ...TWO_BARS, notes, accidentals: "bar" };
  return withNotes({
    ...asked("Look at the key signature and the notes. Which key is this melody in?", spec),
    choices: rng.shuffle([...byLabel.keys()]),
    answer: label,
    explanation: `A key signature of ${signsText(sig)} could mean ${keyLabel(major)} or ${keyLabel(minor)}. The melody ends on ${keyName(key)}, and it has ${evidence}. So it is in <b>${label}</b>.` + markedMelody(spec, telling),
    audio: () => audio.sequence(notes),
    meta: { key, mode, about: [label, `relative of ${keyLabel(major)}`], shows: [keyLabel(partner)] },
  }, (c) => {
    const k = byLabel.get(c);
    return `<b>${c}</b> ${sameKey(k, partner) ? slip : `has ${signsText(M.keySignature(k.key, k.mode))} in its key signature.`}`;
  });
}

// --- Scales -----------------------------------------------------------------

const scaleNotes = (key, form, descending, clef) => centreOn(M.scaleInDirection(key, form, descending), clef);

function pickScale(rng, grade) {
  const { key, mode } = pickGradeKey(rng, grade);
  const form = mode === "major" ? "major" : pick(rng, SCOPE[grade].minorScaleForms);
  const descending = rng.bool();
  const clef = pick(rng, SCOPE[grade].clefs);
  const notes = scaleNotes(key, form, descending, clef);
  const name = `${keyName(key)} ${SCALE_NAME[form]}`;
  // A minor key's forms share all but their 6th and 7th.
  const shows = mode === "minor" ? SCOPE[grade].minorScaleForms.filter((f) => f !== form).map((f) => `${keyName(key)} ${SCALE_NAME[f]} scale`) : [];
  const dir = descending ? "descending" : "ascending";
  return { key, mode, form, descending, clef, notes, name, dir, title: `<b>${name}</b>, ${dir}`, meta: { key, mode, about: [`${name} scale`], shows, partlyShows: [keyLabel({ key, mode })] } };
}

// The meta of a question that prints the scale in full, and so its key's sharps or flats.
const metaInFull = ({ meta }) => ({ ...meta, shows: shownByScale(keyLabel(meta)) });

// A scale's 1st and 8th notes name it, so faults go between them.
const INNER = [1, 2, 3, 4, 5, 6];
const withFaults = (rng, notes, places) => notes.map((n, i) => (places.includes(i) ? misspelt(rng, n, notes) : n));

function scaleChoiceQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const forms = s.mode === "major" ? [] : ["naturalMinor", "harmonicMinor", "melodicMinor"]
    .map((form) => ({ change: () => scaleNotes(s.key, form, s.descending, s.clef) }));
  // Slips both add signs and drop them, so that the number of signs is not a clue. More
  // are dropped, as in a scale with none they can only be added, and one always is where
  // there is only one to drop.
  const [signed, natural] = [true, false].map((has) => rng.shuffle(INNER.filter((i) => !!s.notes[i].accidental === has)));
  const onlyOne = signed.length === 1;
  const places = [0, 1].map((slip) => ((onlyOne && slip === 0) || rng.bool(0.65) ? signed.pop() ?? natural.pop() : natural.pop() ?? signed.pop()));
  const slips = places.map((at) => {
    const wrong = misspelt(rng, s.notes[at], s.notes);
    return [{ change: (notes) => notes.map((n, i) => (i === at ? wrong : n)) }];
  });
  return staveChoices(rng, {
    prompt: `Which is the correctly written scale of ${s.title}?`,
    explanation: `The scale of ${s.title}, is <b>${s.notes.map((n) => M.spelledName(n)).join(" ")}</b>.`,
    audio: () => audio.sequence(s.notes),
    meta: s.meta,
  }, crossedStaves(rng, [forms, ...slips], s.notes, (notes) => ({ clef: s.clef, notes }), 3).map(({ spec }) => {
    const at = spec.notes.findIndex((n, i) => !M.sameSpelling(n, s.notes[i]));
    return { spec, note: at >= 0 ? `Check the ${ORDINALS[at]} note, ${nameWithSign(spec.notes[at])}.` : undefined };
  }));
}

function wrongNotesQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const right = rng.shuffle(INNER).slice(0, 2).sort((a, b) => a - b);
  const notes = withFaults(rng, s.notes, right);
  const spec = { clef: s.clef, notes };
  const ask = `Two notes are wrong in this scale of ${s.title}. Which two?`;
  return pickNotes(rng, {
    ...asked(ask, spec),
    explanation: `${andList(right.map((i) => `${nameWithSign(notes[i])} should be <b>${nameWithSign(s.notes[i])}</b>`))}.` + staffBlock({ clef: s.clef, notes: s.notes }),
    audio: () => audio.sequence(notes),
    ...ringed(foundRings("wrong in this scale", right.map((i) => [on(i)]))),
    meta: s.meta,
  }, right, INNER, (i) => (right.includes(i) ? `Look again at ${notesAt([i])}, ${nameWithSign(notes[i])}.` : `The scale does have ${nameWithSign(notes[i])}.`));
}

const MOST_BY_SIGN = 0.75;
const notAdjacent = (a, b) => Math.abs(a - b) > 1;
function missingNotesQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const [x, y] = pick(rng, INNER.flatMap((a) => INNER.filter((b) => b > a && notAdjacent(a, b)).map((b) => [a, b])));
  const spec = { clef: s.clef, notes: s.notes.map((n, i) => (i === x || i === y ? { ...n, gap: true } : n)) };
  // A wrong note is out by a sign or by a letter. Signs are added as often as they are
  // dropped, whichever the scale has more of, so that their number is not a clue.
  const signed = INNER.filter((i) => s.notes[i].accidental).length;
  const natural = INNER.length - signed;
  const outBySign = (i) => rng.bool(MOST_BY_SIGN * Math.min(1, s.notes[i].accidental ? natural / signed : signed / natural));
  // A letter out, to a note that could itself be missing beside the other gap.
  const wrongAt = (i, fits) => {
    const near = [i - 1, i + 1].filter((k) => INNER.includes(k) && fits(k));
    const to = near.length && !outBySign(i) ? pick(rng, near) : i;
    return { to, note: to === i ? misspelt(rng, s.notes[i], s.notes) : s.notes[to] };
  };
  const { to: movedX, note: wrongX } = wrongAt(x, (k) => notAdjacent(k, y));
  const { note: wrongY } = wrongAt(y, (k) => notAdjacent(x, k) && notAdjacent(movedX, k));
  const words = (a, b) => `${nameWithSign(a)} then ${nameWithSign(b)}`;
  const answer = words(s.notes[x], s.notes[y]);
  const notes = {
    [words(wrongX, s.notes[y])]: "The second gap is right. Think again about the first.",
    [words(s.notes[x], wrongY)]: "The first gap is right. Think again about the second.",
    [words(wrongX, wrongY)]: "Neither gap is right. Name every letter in turn, then check its sign.",
  };
  const ask = `Which two notes fill the gaps in this scale of ${s.title}?`;
  return withNotes({
    ...asked(ask, spec),
    choices: rng.shuffle([answer, ...Object.keys(notes)]),
    answer,
    explanation: `The scale of ${s.title}, is <b>${s.notes.map((n) => M.spelledName(n)).join(" ")}</b>.` + staffBlock({ clef: s.clef, notes: s.notes }),
    audio: () => audio.sequence(s.notes),
    meta: s.meta,
  }, (c) => notes[c]);
}

const stepsOf = (notes) => notes.slice(1).map((n, i) => Math.abs(midi(n) - midi(notes[i])));
const semitonesIn = (notes) => indicesWhere(stepsOf(notes), (step) => step === 1);
// The steps of a scale that are semitones, then three wrong sets: two of the
// steps moved, singly and together. No two steps in a set touch, as no two semitones do.
// Where they can, a step moves to one with as many sharps and flats in `notes`.
function stepsLike(rng, right, notes) {
  const signsIn = (i) => [notes[i], notes[i + 1]].filter((n) => n.accidental).length;
  const apart = (set) => set.every((a, i) => set.every((b, k) => i === k || notAdjacent(a, b)));
  const places = [0, 1, 2, 3, 4, 5, 6].filter((i) => !right.includes(i));
  const moves = right.flatMap((from) => places.map((to) => ({ from, to })));
  const pairs = moves.flatMap((a) => moves.filter((b) => b.from > a.from && b.to !== a.to).map((b) => [a, b]));
  const possible = pairs.filter(([a, b]) => [[a], [b], [a, b]].every((list) => apart(swapped(right, list))));
  const alike = possible.filter((moved) => moved.every(({ from, to }) => signsIn(from) === signsIn(to)));
  const [a, b] = pick(rng, alike.length ? alike : possible);
  return crossedChanges(rng, a, b, (list) => swapped(right, list));
}
const stepRings = (steps) => steps.map((i) => columns(i, i + 1));
// The semitones of a scale, and the step of three that a harmonic minor has.
const semitoneRings = (notes) => ringed(foundRings("semitone", stepRings(semitonesIn(notes))),
  near("augmented 2nd, three semitones", stepRings(indicesWhere(stepsOf(notes), (step) => step === 3))));
const pairName = (notes, i) => `${M.spelledName(notes[i])}-${M.spelledName(notes[i + 1])}`;

function semitonePairsQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const right = semitonesIn(s.notes);
  const words = (steps) => andList(steps.map((i) => pairName(s.notes, i)));
  const byWords = new Map(stepsLike(rng, right, s.notes).map((steps) => [words(steps), steps]));
  const spec = { clef: s.clef, notes: s.notes };
  const ask = `Which pairs of neighbouring notes in this scale of ${s.title}, are a <b>semitone</b> apart?`;
  return withNotes({
    ...asked(ask, spec),
    choices: rng.shuffle([...byWords.keys()]),
    answer: words(right),
    explanation: `The semitones are <b>${words(right)}</b>. ${s.mode === "major" ? "A major scale has them between degrees 3 and 4 and between 7 and 8." : "In a minor scale the 2nd and 3rd degrees are always a semitone apart, and the form decides the rest."}`,
    audio: () => audio.sequence(s.notes),
    ...semitoneRings(s.notes),
    meta: metaInFull(s),
  }, (c) => `${pairName(s.notes, byWords.get(c).find((i) => !right.includes(i)))} is wider than a semitone.`);
}

const scaleDegree = (i, descending) => (descending ? 7 - i : i) % 7 + 1;

// A statement about a written scale: its widest step, its semitones, or the
// technical name of a degree. Only a harmonic minor has an augmented 2nd and three
// semitones, so it is drawn half the time, or a claim of either would mostly be false.
function scaleStatementQuestion(rng, grade) {
  const augmented = rng.bool();
  let s;
  do s = pickScale(rng, grade); while (stepsOf(s.notes).includes(3) !== augmented);
  const isTrue = rng.bool();
  const pairs = semitonesIn(s.notes);
  const degree = rng.int(2, 7);
  const at = s.notes.findIndex((_, i) => scaleDegree(i, s.descending) === degree);
  const claimedAt = isTrue ? at : pick(rng, INNER.filter((i) => i !== at));
  // A lowered 7th is not a leading note, so that name is kept to the forms that raise it.
  const degreeNamed = degree === 7 && s.form === "melodicMinor" && s.descending ? null : {
    says: `The <b>${M.degreeName(degree)}</b> is ${M.spelledName(s.notes[claimedAt])}.`,
    why: `The ${M.degreeName(degree)} is degree ${degree}, which is <b>${M.spelledName(s.notes[at])}</b>.`,
    shown: ringed(foundRings(`the ${M.degreeName(degree)}`, [[on(at)]]), near(claimedAt === at ? "" : "the note named", claimedAt === at ? [] : [[on(claimedAt)]])),
  };
  const widest = Math.max(...stepsOf(s.notes));
  const { says, why, shown } = pick(rng, [
    { says: `The widest step between neighbouring notes is ${isTrue === augmented ? "an <b>augmented 2nd</b>" : "a <b>major 2nd</b>"}.`,
      why: augmented ? "A harmonic minor scale has an <b>augmented 2nd</b> between its 6th and 7th degrees." : "Every step of this scale is a tone or a semitone, so the widest is a <b>major 2nd</b>.",
      shown: ringed(foundRings(augmented ? "augmented 2nd" : "major 2nd", stepRings(indicesWhere(stepsOf(s.notes), (step) => step === widest)))) },
    { says: `It has <b>${isTrue ? pairs.length : pairs.length === 2 ? 3 : 2}</b> pairs of neighbouring notes a semitone apart.`,
      why: `There are <b>${pairs.length}</b>: ${andList(pairs.map((i) => pairName(s.notes, i)))}.`,
      shown: semitoneRings(s.notes) },
    degreeNamed,
  ].filter(Boolean));
  return trueOrFalse(`This is the scale of ${s.title}. ${says}`, isTrue, [{ clef: s.clef, notes: s.notes }], {
    explanation: why, audio: () => audio.sequence(s.notes), ...shown, meta: metaInFull(s),
  });
}

const inClef = (n, from, to) => ({ ...M.fromDiatonic(M.diatonic(n) + N.middleLine(to) - N.middleLine(from)), accidental: n.accidental });

// A scale with no clef: which clef makes it a minor scale?
function clefForScaleQuestion(rng, grade) {
  const { clefs } = SCOPE[grade];
  let s, reading;
  const isMinor = (notes) => ["naturalMinor", "harmonicMinor", "melodicMinor"]
    .some((form) => stepsOf(M.scaleInDirection("A", form, s.descending)).join() === stepsOf(notes).join());
  do {
    s = pickScale(rng, grade);
    reading = Object.fromEntries(clefs.map((c) => [c, s.notes.map((n) => inClef(n, s.clef, c))]));
  } while (s.mode !== "minor" || clefs.filter((c) => isMinor(reading[c])).length !== 1);
  const spec = { clef: s.clef, hideClef: true, notes: s.notes,
    label: `A scale with no clef, ${s.dir}: ${s.notes.map((n) => `${{ "-2": "double flat ", "-1": "flat ", 0: "", 1: "sharp ", 2: "double sharp " }[n.accidental]}${placeWords(n, s.clef)}`).join(", ")}.` };
  return withNotes({
    ...asked("Which clef makes this a <b>minor</b> scale?", spec),
    choices: choices(rng, `${s.clef} clef`, clefs.map((c) => `${c} clef`)),
    answer: `${s.clef} clef`,
    explanation: `In the <b>${s.clef} clef</b> it is the scale of ${s.title}.` + staffBlock({ clef: s.clef, notes: s.notes }),
    audio: () => audio.sequence(s.notes),
    meta: s.meta,
  }, (c) => {
    const [a, b, d] = reading[c.split(" ")[0]];
    return `In the ${c} it would start ${[a, b, d].map((n) => M.spelledName(n)).join(" ")}, which is not how a minor scale ${s.descending ? "comes down" : "begins"}.`;
  });
}

// --- Degrees -----------------------------------------------------------------

// Numbered up to Grade 3 and named after it. A false claim is a step or two out, counting
// on past the tonic, so that each degree is claimed falsely as often as truly.
const CLAIMS_OUT_BY = [-2, -1, 1, 2];
function degreeStatementQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const clef = pick(rng, SCOPE[grade].clefs);
  const notes = scaleNotes(key, mode === "major" ? "major" : "harmonicMinor", false, clef);
  const degree = rng.int(1, 7);
  const isTrue = rng.bool();
  const claimed = isTrue ? degree : (degree + pick(rng, CLAIMS_OUT_BY) + 6) % 7 + 1;
  const name = (d) => (grade < 4 ? `${ORDINALS[d - 1]} degree` : M.degreeName(d));
  const note = notes[degree - 1];
  return trueOrFalse(`This is the <b>${name(claimed)}</b> of <b>${label}</b>.`, isTrue, [{ clef, notes: [note] }], {
    explanation: `${M.spelledName(note)} is the <b>${name(degree)}</b> of ${label}, counting ${keyName(key)} as 1.`,
    audio: () => audio.sequence([notes[0], note]),
    meta: { key, mode, about: [degreeOf(degree, label)] },
  });
}

const api = { signatureChoiceQuestion, accidentalsNeededQuestion, accidentalsSpareQuestion, melodyKeyQuestion, relativeKeyMelodyQuestion, scaleChoiceQuestion,
  wrongNotesQuestion, missingNotesQuestion, semitonePairsQuestion, scaleStatementQuestion, clefForScaleQuestion, degreeStatementQuestion };

export default api;
