// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/keys.js - question generators for the keys strand: key
 * signatures, relative keys, scale degrees, minor-scale forms and the chromatic
 * scale.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import ringing from "../rings.js";

const { pick, choices, itemFromSet, newItemFromSet, tieredChoices, neighbours, tagsOn, staffBlock, a11y, keyName, cap, sigCount, signsText,
  sigOrder, andList, melodicMinorWhy, withNotes, nameWithSign, harmonicChromatic, NEW_LEAN, asked, pickByAnswer, altered } = helpers;
const { keyLabel, shownByScale, gradeKeys, pickInScope, othersInScope, pickGradeKey, pickGradeMinor, placeInAClef, placeOnStaff, degreeOf } = gradeScope;
const { found, ringed, each, on } = ringing;
const SCOPE = curriculum.WRITTEN_SCOPE;
const signs = (key, mode) => signsText(M.keySignature(key, mode));

// The reverse of naming a key's signature: read the drawn signature.
function readKeySignatureQuestion(rng, mode, grade) {
  const fact = `${mode}Keys`;
  const pool = SCOPE[grade][fact];
  const label = (k) => keyLabel({ key: k, mode });
  // The keys a learner may take `key` for: a minor key's relative major with its mode
  // changed, or the key named by a major key's last sharp or flat.
  const mistakenFor = (key) => {
    const { count, type, accidentals } = M.keySignature(key, mode);
    const tagged = mode === "minor" ? [[M.relativeMajorOf(key), "relative-parallel"]]
      : count ? [[accidentals[accidentals.length - 1] + (type === "sharp" ? "#" : "b"), "keysig-last-accidental"]] : [];
    return tagged.filter(([k]) => pool.includes(k)).map(([k, id]) => [label(k), id]);
  };
  const { item: key, list } = newItemFromSet(rng, pool, SCOPE[grade].added[fact], label, (first) => tieredChoices(rng, label(first),
    [mistakenFor(first).map(([c]) => c), ...othersInScope(rng, grade, fact, first).map((k) => [label(k)])]));
  const known = mistakenFor(key);
  const sig = M.keySignature(key, mode);
  const spec = { clef: pick(rng, SCOPE[grade].clefs), keySignature: sig };
  let why = sig.count === 0
    ? `No sharps or flats: <b>${label(key)}</b>.`
    : `${cap(sigCount(sig))} (${sigOrder(sig)}) is the signature of <b>${label(key)}</b>.`;
  if (mode === "major" && sig.count > 0) why += " With sharps, the key note is a semitone above the last sharp.";
  if (mode === "major" && sig.count < -1) why += " With flats, the key note is the second-to-last flat.";
  if (mode === "minor") why += ` A minor key shares its relative major's signature (${keyName(M.relativeMajorOf(key))} major), which starts on the 3rd note of the minor scale.`;
  return withNotes({
    ...asked(`Which <b>${mode}</b> key has this key signature?`, spec),
    choices: list,
    answer: label(key),
    explanation: why,
    meta: { type: "keyRead", key, mode, about: [label(key)], distractors: tagsOn(list, label(key), known) },
  }, (c) => `<b>${c}</b> has ${signs(pool.find((k) => label(k) === c), mode)}.`);
}

const countOf = (key, mode) => M.keySignature(key, mode).count;

function parallelMajorSig(key, mode) {
  return mode === "minor" && key in M.MAJOR_SIGNATURES ? M.keySignature(key, "major") : null;
}

// Four signatures to choose from and a key that has one of them. Two sizes are
// drawn, each as sharps and as flats, then the answer about evenly from the four, so that
// neither the grade's new keys nor a sign in the key's name points to it. One size is
// always new to the grade where it can be, and is asked for a little more often.
const NO_SIGNS_SHARE = 0.2;
function keyFromFour(rng, mode, grade) {
  const keys = SCOPE[grade][`${mode}Keys`];
  const counts = keys.map((k) => countOf(k, mode));
  const sizeOf = (k) => Math.abs(countOf(k, mode));
  const paired = [...new Set(keys.map(sizeOf))].filter((n) => n && counts.includes(n) && counts.includes(-n));
  if (paired.length < 2) return keyFromScope(rng, mode, grade);
  const hasPair = (k) => paired.includes(sizeOf(k));
  const added = SCOPE[grade].added[`${mode}Keys`].filter(hasPair);
  const drawn = pick(rng, added.length ? added : keys.filter(hasPair));
  const others = paired.filter((n) => n !== sizeOf(drawn));
  const parallel = Math.abs(parallelMajorSig(drawn, mode)?.count ?? 0);
  const second = others.includes(parallel) && rng.bool() ? parallel : pick(rng, others);
  const four = [sizeOf(drawn), -sizeOf(drawn), second, -second];
  let answers = four;
  if (counts.includes(0) && rng.bool(NO_SIGNS_SHARE)) {
    // One gives way to "none", which leaves another the only one with its sign. That one
    // is not asked for, or the sign in a name such as G♭ major would pick it out.
    const replaced = rng.int(0, 3);
    answers = four.filter((count, i) => i !== replaced && Math.sign(count) !== Math.sign(four[replaced])).concat(0);
    four[replaced] = 0;
  }
  const keyWith = (count) => keys[counts.indexOf(count)];
  const fresh = answers.filter((count) => added.includes(keyWith(count)));
  return { key: keyWith(pick(rng, fresh.length > 1 && rng.bool(NEW_LEAN) ? fresh : answers)), list: rng.shuffle(four.map((count) => sigCount(M.keySignature(keyWith(count), mode)))) };
}

// The same for a grade with too few keys to pair: every signature its keys have, made
// up to four with others drawn without regard to the key.
function keyFromScope(rng, mode, grade) {
  const own = SCOPE[grade][`${mode}Keys`].map((k) => sigCount(M.keySignature(k, mode)));
  const rest = rng.shuffle(signatureCounts(grade).filter((c) => !own.includes(c)));
  return { key: pickInScope(rng, grade, `${mode}Keys`), list: rng.shuffle([...own, ...rest].slice(0, 4)) };
}

function keysigChoices(rng, mode, grade) {
  const { key, list } = keyFromFour(rng, mode, grade);
  const answer = sigCount(M.keySignature(key, mode));
  const parallel = parallelMajorSig(key, mode);
  const tagged = parallel ? [[sigCount(parallel), "relative-parallel"]] : [];
  return { choices: list, answer, meta: { type: "keysig", key, mode, about: [keyLabel({ key, mode })], distractors: tagsOn(list, answer, tagged) } };
}

// The signatures a grade's keys use, as "how many" answers.
function signatureCounts(grade) {
  const sigs = gradeKeys(grade).map(({ key, mode }) => M.keySignature(key, mode));
  return [...new Set(sigs.sort((x, y) => x.count - y.count).map(sigCount))];
}

// A grade's key signatures, read from the staff or counted from the key name,
// weighted toward the keys the grade adds. Without a mode, major and minor are
// equally likely.
function keySignatureQuestion(rng, grade, mode = rng.bool() ? "major" : "minor") {
  if (rng.bool()) return readKeySignatureQuestion(rng, mode, grade);
  const asked = keysigChoices(rng, mode, grade);
  const { key } = asked.meta;
  const sig = M.keySignature(key, mode);
  const label = keyLabel({ key, mode });
  let explanation = sig.count === 0
    ? `${label} has no sharps or flats.`
    : `${label} has <b>${sigCount(sig)}</b>: ${sigOrder(sig)}, added in the fixed circle-of-fifths order.`;
  if (mode === "minor") explanation += ` A minor key borrows the signature of its relative major, ${keyName(M.relativeMajorOf(key))} major.`;
  return withNotes({
    prompt: `How many sharps or flats are in the key signature of <b>${label}</b>?`,
    ...asked,
    explanation: explanation + staffBlock({ clef: "treble", keySignature: sig }),
  }, (c) => {
    const owners = gradeKeys(grade).filter((k) => sigCount(M.keySignature(k.key, k.mode)) === c);
    const owner = owners.find((k) => k.mode === mode) || owners[0];
    return `<b>${keyLabel(owner)}</b> has ${signs(owner.key, owner.mode)}.`;
  });
}

// Minor keys use the harmonic form, whose degrees the specification numbers.
function degreeNumberQuestion(rng, grade) {
  const { key, mode, label: keyLabel } = pickGradeKey(rng, grade);
  const { clef, notes: sc } = placeInAClef(rng, grade, M.keyScale(key, mode));
  const degrees = ["2", "3", "4", "5", "6", "7"];
  const { item: correct, list } = itemFromSet(rng, degrees, pick(rng, degrees), String, (d) => rng.shuffle(neighbours(rng, degrees, d, 4)));
  const degree = Number(correct);
  const note = sc[degree - 1];
  const spec = { clef, keySignature: M.keySignature(key, mode), notes: [note] };
  return withNotes({
    ...asked(`In <b>${keyLabel}</b>, which degree of the scale is this note? (the tonic is 1)`, spec),
    choices: list,
    answer: correct,
    explanation: `Counting ${keyName(key)} as 1 and stepping up the scale, ${M.spelledName(note)} is degree <b>${degree}</b>. The degree number and the interval number above the tonic are the same count.`,
    audio: () => audio.sequence([sc[0], note]),
    meta: { about: [degreeOf(degree, keyLabel)] },
  }, (c) => `Degree ${c} of ${keyLabel} is <b>${M.spelledName(sc[c - 1])}</b>.`);
}

// Relative keys share a key signature; the parallel key (same tonic) is the
// usual mix-up, so it is offered whenever the grade sets it.
function relativeKeyQuestion(rng, grade) {
  const { minorKeys, majorKeys } = SCOPE[grade];
  const majors = minorKeys.map(M.relativeMajorOf);
  const major = pick(rng, majors);
  const minor = M.relativeMinorOf(major);
  const askMinor = rng.bool();
  const from = askMinor ? `${keyName(major)} major` : `${keyName(minor)} minor`;
  const correct = askMinor ? `${keyName(minor)} minor` : `${keyName(major)} major`;
  const parallel = askMinor ? `${keyName(major)} minor` : `${keyName(minor)} major`;
  const parallelSet = askMinor ? minorKeys.includes(major) : majorKeys.includes(minor);
  const others = majors.filter((k) => k !== major)
    .map((k) => askMinor ? `${keyName(M.relativeMinorOf(k))} minor` : `${keyName(k)} major`);
  const signature = (label) => {
    const [tonic, mode] = label.split(" ");
    return signs(M.spelledName(M.parseSpelled(tonic), { unicode: false }), mode);
  };
  return withNotes({
    prompt: `What is the <b>relative ${askMinor ? "minor" : "major"}</b> of <b>${from}</b>?`,
    choices: tieredChoices(rng, correct, [parallelSet ? [parallel] : [], others]),
    answer: correct,
    meta: { about: [`relative of ${keyName(major)} major`] },
    explanation: `${keyName(major)} major and ${keyName(minor)} minor share a key signature, so each is the other's relative. The relative minor's tonic is the 6th degree of the major scale. ${parallel} has the same tonic as ${from}, which makes it the <i>parallel</i> key, not the relative.` + staffBlock({ clef: "treble", keySignature: M.keySignature(major, "major") }),
  }, (c) => `<b>${c}</b> has ${signature(c)}, but ${from} has ${signature(from)}. Relative keys share one signature.`);
}

// A melodic minor scale on the staff, either correct or with its 6th, its 7th
// or both spelt as they would be going the other way.
function melodicMinorQuestion(rng) {
  const root = keyName(pickGradeMinor(rng, 3));
  const up = rng.bool();
  const dir = up ? "ascending" : "descending";
  const { clef, notes: correct } = placeInAClef(rng, 3, M.scaleInDirection(root, "melodicMinor", !up));
  const otherWay = placeOnStaff(3, clef, M.scaleInDirection(root, "melodicMinor", up).reverse());
  const variable = up ? [5, 6] : [1, 2];
  const faults = [[], [variable[0]], [variable[1]], variable];
  const fault = pick(rng, faults);
  const notes = correct.map((n, i) => (fault.includes(i) ? otherWay[i] : n));
  // Every choice describes the notes printed: a note that is right as it
  // stands is offered with the change that would spoil it.
  const verdict = (places) => (places.length
    ? `No - ${andList(places.map((i) => `${M.spelledName(notes[i])} should be ${nameWithSign((fault.includes(i) ? correct : otherWay)[i])}`))}`
    : "Yes - it is written correctly");
  const answer = verdict(fault);
  // Whether the notes the picked verdict changes needed it, and whether it
  // leaves a wrong note unmentioned; never which.
  const verdictNote = (c) => {
    const claimed = faults.find((places) => verdict(places) === c);
    const spoiled = claimed.filter((i) => !fault.includes(i)).map((i) => `<b>${M.spelledName(notes[i])}</b>`);
    if (!claimed.length) return "Something is wrong here: look at the 6th and 7th degrees, the only two that change.";
    if (spoiled.length) return `${andList(spoiled)} ${spoiled.length > 1 ? "are" : "is"} right as written, so changing ${spoiled.length > 1 ? "them" : "it"} would spoil the scale.`;
    return "That note does need changing, but it is not the only one.";
  };
  const spec = { clef, notes };
  return withNotes({
    ...asked(`Is this a correctly written <b>${root} melodic minor</b> scale, <b>${dir}</b>?`, spec),
    choices: choices(rng, answer, faults.map(verdict)),
    answer,
    explanation: `<b>${answer}.</b> ${melodicMinorWhy(correct, !up)}` + staffBlock({ clef, notes: correct }),
    audio: () => audio.sequence(notes),
    ...ringed(found(fault.length ? "wrong going this way" : "the 6th and 7th, right going this way", each((fault.length ? fault : variable).map((i) => on(i))))),
    meta: { about: [`${root} melodic minor scale`], shows: shownByScale(`${root} minor`) },
  }, verdictNote);
}
const NEITHER = "neither of them";
// How a harmonic or melodic minor scale treats the 6th and 7th going up and coming
// down, and two ways that belong to neither.
const MINOR_FORMS = [
  { label: "harmonic minor", raised: { up: [7], down: [7] } },
  { label: "melodic minor", raised: { up: [6, 7], down: [] } },
  { label: NEITHER, raised: { up: [], down: [6, 7] } },
  { label: NEITHER, raised: { up: [6], down: [6] } },
];
const FORM_CHOICES = [...new Set(MINOR_FORMS.map((form) => form.label))];
const RAISED = { "": "neither the 6th nor the 7th", 6: "only the 6th", 7: "only the 7th", "6,7": "both the 6th and the 7th" };
const raisedIn = (degrees) => RAISED[degrees.join()];
function minorFormQuestion(rng) {
  const root = keyName(pickGradeMinor(rng, 3));
  const rises = rng.bool();
  const way = rises ? "up" : "down";
  const going = rises ? "going up" : "coming down";
  const form = pickByAnswer(rng, MINOR_FORMS, (x) => x.label);
  const { label } = form;
  const raised = form.raised[way];
  const scale = M.scale(root, "naturalMinor").map((n, i) => (raised.includes(i + 1) ? altered(n, 1) : n));
  const spec = placeInAClef(rng, 3, rises ? scale : [...scale].reverse());
  const [sixth, seventh] = [5, 6].map((i) => M.spelledName(scale[i]));
  const rule = (name) => `the ${name}, ${going}, has ${raisedIn(MINOR_FORMS.find((f) => f.label === name).raised[way])} raised`;
  const verdict = label === NEITHER ? `${cap(rule("harmonic minor"))}, and ${rule("melodic minor")}, so it is <b>neither</b>.` : `This is <b>${root} ${label}</b>.`;
  const natural = raised.length ? "" : " These are the notes of the key signature, which make the <b>natural minor</b>.";
  const unnamed = natural && rises ? " It has no leading note, and the exam does not ask for it by name." : "";
  return withNotes({
    ...asked(`This scale starts on the key note of <b>${root} minor</b>, ${going}. Which form is it?`, spec),
    choices: FORM_CHOICES,
    answer: label,
    explanation: `The 6th is ${sixth} and the 7th is ${seventh}, so ${raisedIn(raised)} ${raised.length > 1 ? "are" : "is"} raised. ${verdict}${natural}${unnamed}`,
    audio: () => audio.sequence(spec.notes),
    ...ringed(found(`the 6th and 7th: ${raisedIn(raised)} raised`, each([5, 6].map((i) => on(rises ? i : 7 - i))))),
    meta: { about: [`${root} ${label === NEITHER ? "melodic minor" : label} scale`], shows: shownByScale(`${root} minor`) },
  }, (c) => (c === NEITHER ? "Compare the 6th and 7th with the key signature. One of the two forms treats them just this way in this direction." : `${cap(rule(c))}.`));
}

// Minor keys use the harmonic form, whose raised 7th is the leading note.
function degreeNameQuestion(rng) {
  const { key, mode, label: k } = pickGradeKey(rng, 4);
  const degree = rng.int(1, 7);
  const { clef, notes: sc } = placeInAClef(rng, 4, M.keyScale(key, mode));
  const noteName = M.spelledName(sc[degree - 1]);
  const correct = M.degreeName(degree);
  const blurbs = {
    tonic: "the home note the key is named after (from Latin <i>tonus</i>, tone)",
    supertonic: "one step above the tonic (Latin <i>super</i> = above)",
    mediant: "midpoint between tonic (1) and dominant (5) - degree 3 sits exactly in the middle (Latin <i>medius</i> = middle)",
    subdominant: "a 5th <i>below</i> the tonic - the dominant's mirror image (Latin <i>sub</i> = below/beneath). The naming scheme pairs each upper degree with a lower one: dominant ↔ subdominant, mediant ↔ submediant",
    dominant: "a 5th above the tonic - the most powerful pull back home",
    submediant: "midpoint between the tonic and the subdominant below it, just as the mediant is the midpoint between the tonic and the dominant above it (Latin <i>sub</i> = below)",
    "leading note": "a semitone below the tonic, leaning up into it - the 'leader' toward home. This name only applies in major and harmonic/melodic (ascending) minor, where the 7th is raised; in natural minor the 7th sits a whole tone below the tonic and is called the <i>subtonic</i> instead",
  };
  const spec = { clef, keySignature: M.keySignature(key, mode), notes: [sc[degree - 1]] };
  return withNotes({
    ...asked(`In <b>${k}</b>, what is the technical name of this note?`, spec),
    choices: choices(rng, correct, M.DEGREE_NAMES),
    answer: correct,
    explanation: `Degree ${degree} of ${k} is <b>${noteName}</b>, the <b>${correct}</b> - ${blurbs[correct]}.`,
    audio: () => audio.note(sc[degree - 1]),
    meta: { about: [degreeOf(degree, k)] },
  }, (c) => `The <b>${c}</b> is degree ${M.DEGREE_NAMES.indexOf(c) + 1} of the scale.`);
}
// Places in a harmonic chromatic scale, in semitones above its tonic.
const FLAT_SECOND = 1;
const FLAT_THIRD = 3;
const SHARP_FOURTH = 6;
const FLAT_SEVENTH = 10;
const CHROMATIC_VERDICTS = {
  correct: "Yes - it is written correctly",
  missing: "No - a semitone is missing",
  repeated: "No - the same pitch is written twice",
  crowded: "No - three notes share a line or space",
};
const CHROMATIC_NOTES = {
  [CHROMATIC_VERDICTS.correct]: "There is a fault here. Check that every step is a semitone, then count the notes on each line and space.",
  [CHROMATIC_VERDICTS.missing]: "A missing semitone would leave a step of a whole tone, and no step here is that wide.",
  [CHROMATIC_VERDICTS.repeated]: "A pitch written twice would put two notes that sound the same side by side, and no two here do.",
  [CHROMATIC_VERDICTS.crowded]: "Count the notes on each line and space, with or without a sharp or flat: none has three here. The two key notes are an octave apart, so they are on different ones.",
};
const CHROMATIC_RULE = "A chromatic scale moves only by semitones, sounds each of the twelve pitches once before the octave, and puts one or two notes on every line and space in turn.";

// A chromatic scale on the staff that is either correct or has one fault.
function chromaticStaffQuestion(rng) {
  const { clef, notes: correct } = placeInAClef(rng, 4, harmonicChromatic(M.parseSpelled(pick(rng, ["C", "D", "F", "G", "A", "Bb"]), 4)));
  const [tonic] = correct;
  const raisedStart = rng.bool();
  if (raisedStart) correct[FLAT_SECOND] = M.transpose(tonic, 1, "augmented");
  const notes = correct.slice();
  const fault = pick(rng, Object.keys(CHROMATIC_VERDICTS));
  let why;
  let faulty = []; // the notes at fault
  if (fault === "missing") {
    const i = rng.int(1, correct.length - 2);
    const [gone] = notes.splice(i, 1);
    faulty = [notes[i - 1], notes[i]];
    why = `${M.spelledName(notes[i - 1])} to ${M.spelledName(notes[i])} is two semitones: ${M.spelledName(gone)} is missing between them.`;
  } else if (fault === "repeated") {
    const twin = M.transpose(notes[SHARP_FOURTH], 2, "diminished");
    notes.splice(SHARP_FOURTH + 1, 0, twin);
    faulty = [notes[SHARP_FOURTH], twin];
    why = `${M.spelledName(notes[SHARP_FOURTH])} and ${M.spelledName(twin)} are the same pitch, so the scale stands still for a step.`;
  } else if (fault === "crowded") {
    // After a raised first step the 2nd degree's line has room for two notes.
    const i = raisedStart ? FLAT_SEVENTH : pick(rng, [FLAT_THIRD, FLAT_SEVENTH]);
    const respelt = M.transpose(notes[i], 2, "diminished", -1);
    notes[i] = respelt;
    faulty = notes.filter((n) => M.diatonic(n) === M.diatonic(respelt));
    const three = andList(faulty.map((n) => M.spelledName(n)));
    why = `Every step is a semitone, but ${three} share one line or space. Write ${M.spelledName(correct[i])} instead of ${M.spelledName(respelt)}.`;
  } else {
    why = "It passes every check.";
  }
  const descending = rng.bool();
  const dir = descending ? "descending" : "ascending";
  if (descending) { notes.reverse(); correct.reverse(); }
  const spec = { clef, notes, accidentals: "bar" };
  const answer = CHROMATIC_VERDICTS[fault];
  return withNotes({
    prompt: `Is this a correctly written <b>chromatic scale</b>, ${dir} from <b>${M.spelledName(tonic)}</b>?` + staffBlock(spec),
    a11yText: a11y(`Is this a correctly written chromatic scale, ${dir} from ${M.spelledName(tonic, { unicode: false })}?`, spec),
    choices: choices(rng, answer, Object.values(CHROMATIC_VERDICTS)),
    answer,
    explanation: `<b>${answer}.</b> ${why} ${CHROMATIC_RULE} One correct spelling:` + staffBlock({ clef, notes: correct, accidentals: "bar" }),
    audio: () => audio.sequence(notes, 0.3, 0.34),
    ...ringed(found({ missing: "two semitones apart", repeated: "the same pitch twice", crowded: "three on one line or space" }[fault],
      [faulty.map((n) => on(notes.indexOf(n)))])),
    meta: { about: [`chromatic scale from ${M.spelledName(tonic)}`] },
  }, (c) => CHROMATIC_NOTES[c]);
}

// Grade 4: the chromatic scale - all twelve semitones. Tested by its defining
// properties rather than a single spelling (chromatic spelling varies).
function chromaticFactQuestion(rng) {
  const forms = [
    { prompt: `A <b>chromatic scale</b> moves entirely by which interval?`, answer: "semitones",
      distractors: {
        tones: "Moving only by tones gives a whole-tone scale, which leaves out half the keys on the piano.",
        "alternating tones and semitones": "Every step of a chromatic scale is the same size.",
        "minor 3rds": "Moving by minor 3rds reaches the octave in only four steps, leaving most keys out.",
      },
      why: `Every step is the smallest on the keyboard - one semitone - so the scale touches every key, white and black, in turn. 'Chromatic' is from Greek <i>chroma</i>, colour: these in-between notes add colour outside the plain diatonic scale.` },
    { prompt: `How many different pitches does a <b>chromatic scale</b> have within one octave (before it repeats)?`, answer: "12",
      distractors: {
        7: "7 is how many different notes a major or minor scale has.",
        8: "8 is a major scale with its key note counted again at the top.",
        5: "5 is only the black keys in an octave.",
        13: "13 counts the starting note again at the top.",
      },
      why: `Twelve semitones divide the octave. The major and minor scales each select 7 of those 12; the chromatic scale uses all of them. The 13th note is the starting pitch an octave higher.` },
    { prompt: `A major scale has 7 notes per octave. How many <i>extra</i> notes does a chromatic scale add to fill the octave?`, answer: "5",
      distractors: {
        3: "7 and 3 make 10. Count every key in an octave, black and white.",
        7: "7 is how many the major scale already has.",
        12: "12 is all the notes, including the major scale's own.",
        2: "7 and 2 make 9. Count every key in an octave, black and white.",
      },
      why: `7 diatonic + 5 chromatic = 12. Those 5 fill the whole-tone gaps of the major scale - the same 5 as the black keys in the pattern starting on C.` },
  ];
  const f = pick(rng, forms);
  return withNotes({
    prompt: f.prompt,
    choices: choices(rng, f.answer, Object.keys(f.distractors)),
    answer: f.answer,
    explanation: `<b>${f.answer}.</b> ${f.why}`,
    meta: { type: "scale" },
  }, (c) => f.distractors[c]);
}

function chromaticScaleQuestion(rng) {
  return rng.bool(0.8) ? chromaticStaffQuestion(rng) : chromaticFactQuestion(rng);
}

const api = { keySignatureQuestion, degreeNumberQuestion, relativeKeyQuestion, melodicMinorQuestion,
  minorFormQuestion, degreeNameQuestion, chromaticScaleQuestion };

export default api;
