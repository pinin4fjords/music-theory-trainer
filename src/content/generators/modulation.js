// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/modulation.js - question generators for modulation from a major or
 * minor key to the five closely related to it, and to others.
 *
 * Default export: the module's API object.
 *   modulationQuestion(rng) -> a Question (see core/validate.js)
 *   unrelatedQuestion(rng) -> a Question on a move to a key that is not closely related
 *   relatedKeys(home) -> the five, as { key, mode, label, relation }
 *   pickHome(rng) -> a key of Grade 6 whose five are all keys of the grade
 *   newSign(home, target) -> the note that shows the move, as { note, raised }, or null
 *        for a move to the relative major, which brings no new note
 */
import M from "../../music.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import chordsInKey from "../chords-in-key.js";
import fourParts from "../four-parts.js";
import ringing from "../rings.js";

const { pick, itemFromSet, choices, taggedChoices, asked, noteList, placeFrom, TREBLE_CHORD_FLOOR, nameWithSign, withNotes } = helpers;
const { keyLabel, gradeKeys, relativeKey, sameKey } = gradeScope;
const { triadsIn } = chordsInKey;
const { chordOf, setOnStaves } = fourParts;
const { found, near, ringed, on } = ringing;

const plainName = (n) => M.spelledName(n, { unicode: false });

// The dominant and subdominant keep the home key's mode; the other three are the
// relatives of those and of the home key itself.
function eitherSide({ key, mode }) {
  const scale = M.keyScale(key, mode);
  return { dominant: { key: plainName(scale[4]), mode }, subdominant: { key: plainName(scale[3]), mode } };
}
function relatedKeys(home) {
  const own = eitherSide(home);
  const other = home.mode === "major" ? "minor" : "major";
  return [
    { ...own.dominant, relation: "dominant" },
    { ...own.subdominant, relation: "subdominant" },
    { ...relativeKey(home), relation: `relative ${other}` },
    { ...relativeKey(own.dominant), relation: `relative ${other} of the dominant` },
    { ...relativeKey(own.subdominant), relation: `relative ${other} of the subdominant` },
  ].map((k) => ({ ...k, label: keyLabel(k) }));
}
const KEYS = gradeKeys(6);
// Home keys whose related keys are all keys of the grade, as they are when the dominant
// and subdominant are.
const HOMES = KEYS.filter((home) => Object.values(eitherSide(home)).every((k) => KEYS.some((x) => sameKey(x, k))));
function pickHome(rng) {
  const mode = rng.bool() ? "major" : "minor";
  const { key } = pick(rng, HOMES.filter((k) => k.mode === mode));
  return { key, mode, label: keyLabel({ key, mode }) };
}

// The new key's own sign: its leading note, or the 7th of its V7, whichever the home
// key signature does not give. None for a move to the relative major.
function newSign(home, target) {
  const sig = M.keySignature(home.key, home.mode);
  const [, leading, , seventh] = M.seventh(target.key, target.mode, 5);
  const outside = (n) => !M.inKeySignature(sig, n);
  if (outside(leading)) return { note: leading, raised: true };
  return outside(seventh) ? { note: seventh, raised: false } : null;
}

const spelledAlike = (a, b) => noteList(a) === noteList(b);
// The major and minor triads of a key that may serve as a pivot.
const pivotable = ({ key, mode }) => triadsIn(key, mode).filter((t) => t.usual && !t.roman.endsWith("°"));
// Those that two keys share, as { notes, from, to } with the numeral in each.
function pivots(home, target) {
  const there = pivotable(target);
  return pivotable(home).flatMap((t) => {
    const match = there.find((x) => spelledAlike(x.notes, t.notes));
    return match ? [{ notes: t.notes, from: t, to: match }] : [];
  });
}

// A pivot in the shape chordOf gives. None of its notes has to move by step.
const triadChord = ({ notes, from }) => ({ roman: from.roman, notes, root: notes[0], tends: [] });

// A passage in four parts: the home key settled, a chord both keys share, then the
// dominant 7th of the new key, where it breaks off.
function passage(rng, home, target) {
  const at = (key, degree, seventh) => chordOf(key.key, key.mode, degree, 0, seventh);
  const shared = pivots(home, target).filter((p) => p.to.degree !== 5);
  const best = shared.filter((p) => [2, 4].includes(p.to.degree));
  const pivot = pick(rng, best.length ? best : shared.filter((p) => [1, 6].includes(p.to.degree)));
  const isHome = pivot.from.degree === 1;
  const opening = [at(home, 1), at(home, 5), at(home, 1)];
  const chords = [...opening, ...(isHome ? [] : [triadChord(pivot)]), at(target, 5, true)];
  const lengths = isHome ? ["h", "h", "w", "w"] : ["h", "h", "h", "h", "w"];
  const spec = setOnStaves(rng, home, chords, lengths, { barlines: isHome ? [1, 2] : [1, 3] });
  return { spec, pivot };
}

// Every note of a passage that is spelled like `note`, among the chords that `where` passes.
const spelledLike = (spec, note, where) => spec.staves.flatMap((s, stave) => s.notes.flatMap((chord, i) =>
  (where(i === s.notes.length - 1) ? chord.flatMap((n, head) => (M.sameName(n, note) ? [[on(i, { stave, head })]] : [])) : [])));
const inLast = (isLast) => isLast;
const beforeLast = (isLast) => !isLast;

// Rings the note that shows the new key, and a minor home key's own raised 7th, which could be taken for one.
function signRings(spec, home, sign) {
  const homeLeading = M.triad(home.key, home.mode, 5)[1];
  const telling = sign ? sign.note : M.stepInKey(homeLeading, 0, M.keySignature(home.key, home.mode));
  const isRaised = sign && home.mode === "minor";
  return ringed(found(sign ? `the new note, ${nameWithSign(telling)}` : `${nameWithSign(telling)}, in place of ${nameWithSign(homeLeading)}`, spelledLike(spec, telling, inLast)),
    near(`only the raised 7th of ${home.label}`, isRaised ? spelledLike(spec, homeLeading, beforeLast) : []));
}

// What tells the listener of a new key: its new sign, or a home leading note given up.
function signWhy(home, target, sign) {
  const homeLeading = M.triad(home.key, home.mode, 5)[1];
  if (!sign) return `No note is new, but the leading note of ${home.label}, ${nameWithSign(homeLeading)}, gives way to ${nameWithSign(M.stepInKey(homeLeading, 0, M.keySignature(home.key, home.mode)))}.`;
  return `The new note is <b>${nameWithSign(sign.note)}</b>, ${sign.raised ? `the leading note of ${target.label}` : `the 4th of ${target.label} and the 7th of its V7`}.`
    + (home.mode === "minor" ? ` The ${nameWithSign(homeLeading)} earlier on is only the raised 7th of ${home.label}, so it does not mark a change of key.` : "");
}

function destinationQuestion(rng) {
  const home = pickHome(rng);
  const related = relatedKeys(home);
  const { item: target, list } = itemFromSet(rng, related, pick(rng, related), (k) => k.label,
    (own) => choices(rng, own.label, related.map((k) => k.label)));
  const { spec, pivot } = passage(rng, home, target);
  const sign = newSign(home, target);
  const seventh = (k) => noteList(M.seventh(k.key, k.mode, 5));
  return withNotes({
    ...asked(`This passage starts in <b>${home.label}</b> and breaks off just before a cadence in a new key. Which key is it moving to?`, spec),
    choices: list,
    answer: target.label,
    explanation: `The last chord, ${seventh(target)}, is V7 of <b>${target.label}</b>, the ${target.relation} of ${home.label}. ${signWhy(home, target, sign)} `
      + `The chord before it, ${noteList(pivot.notes)}, is ${pivot.from.roman} in ${home.label} and ${pivot.to.roman} in ${target.label}: a pivot chord.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
    ...signRings(spec, home, sign),
    meta: { type: "modulation", form: "accidental", key: home.key, mode: home.mode,
      ...(sign && { accidental: M.spelledName(sign.note), raised: sign.raised }) },
  }, (c) => `The V7 of <b>${c}</b> is ${seventh(related.find((k) => k.label === c))}.`);
}

const DISTANCE = {
  dominant: "The dominant is a 5th above the key note",
  subdominant: "The subdominant is a 4th above the key note",
  "relative minor": "The relative minor is a minor 3rd below the key note and shares the key signature",
  "relative major": "The relative major is a minor 3rd above the key note and shares the key signature",
};
function relationQuestion(rng) {
  const home = pickHome(rng);
  const related = relatedKeys(home);
  const asking = pick(rng, related.slice(0, 3));
  const [dominant, subdominant] = related.map((k) => k.label);
  const mirror = { [dominant]: subdominant, [subdominant]: dominant }[asking.label];
  const { choices: list, distractors } = taggedChoices(rng, asking.label, mirror ? [[mirror, "dominant-subdominant"]] : [], related.map((k) => k.label));
  const keeps = asking.mode === "minor" && home.mode === "minor" ? " The closely related key there is minor, like the home key." : "";
  return withNotes({
    prompt: `Which key is the <b>${asking.relation}</b> of <b>${home.label}</b>, among those closely related to it?`,
    choices: list,
    answer: asking.label,
    meta: { type: "modulation", form: "relation", dominant, subdominant, distractors, revises: true },
    explanation: `${DISTANCE[asking.relation]}, so it is <b>${asking.label}</b>.${keeps} The other closely related keys are ${M.andList(related.filter((k) => k !== asking).map((k) => k.label))}.`,
  }, (c) => `<b>${c}</b> is the ${related.find((k) => k.label === c).relation} of ${home.label}.`);
}

function pivotQuestion(rng) {
  const home = pickHome(rng);
  const target = pick(rng, relatedKeys(home));
  const shared = pivots(home, target);
  // The numeral in the home key gives the chord's quality away, so two of the choices are
  // major and two minor.
  const there = pivotable(target);
  const isMinor = (t) => t.roman === t.roman.toLowerCase();
  const { item: p, list } = itemFromSet(rng, shared, pick(rng, shared), (x) => x.to.roman,
    ({ to }) => {
      const [same, other] = [true, false].map((like) => there.filter((t) => t.roman !== to.roman && (isMinor(t) === isMinor(to)) === like));
      return rng.shuffle([to, pick(rng, same), ...rng.shuffle(other).slice(0, 2)].map((t) => t.roman));
    });
  const spec = { clef: "treble", keySignature: M.keySignature(home.key, home.mode), notes: [placeFrom(p.notes, TREBLE_CHORD_FLOOR)] };
  return withNotes({
    ...asked(`Music moves from <b>${home.label}</b> to <b>${target.label}</b>, with this chord as the pivot. It is ${p.from.roman} in ${home.label}. What is it in ${target.label}?`, spec),
    choices: list,
    answer: p.to.roman,
    explanation: `${noteList(p.notes)} belongs to both keys. Its root, ${M.spelledName(p.notes[0])}, is degree ${p.from.degree} of ${home.label} and degree ${p.to.degree} of ${target.label}, so there it is <b>${p.to.roman}</b>, the ${M.degreeName(p.to.degree)} chord.`,
    audio: () => audio.chord(p.notes),
    meta: { key: home.key, mode: home.mode },
  }, (c) => `<b>${c}</b> in ${target.label} is ${noteList(there.find((t) => t.roman === c).notes)}.`);
}

function modulationQuestion(rng) {
  return rng.pickWeighted([[destinationQuestion, 50], [pivotQuestion, 35], [relationQuestion, 15]], ([, weight]) => weight)[0](rng);
}

// A key further off is reached through a note that the home tonic chord shares with its
// dominant 7th, so that one part can hold it while the rest move.
// Semitones from the home key note up to a V7 that no part could reach without an
// augmented or diminished step.
const OUT_OF_REACH = { major: [3, 6], minor: [11] };
function unrelatedQuestion(rng) {
  const home = pickHome(rng);
  const near = [home, ...relatedKeys(home)];
  const tonic = M.triad(home.key, home.mode, 1);
  const targets = HOMES.filter((k) => !near.some((x) => sameKey(x, k)) && k.key !== home.key).flatMap((k) => {
    const seventh = M.seventh(k.key, k.mode, 5);
    const held = tonic.find((n) => seventh.some((x) => plainName(x) === plainName(n)));
    const up = (M.spelledToMidi(seventh[0]) - M.spelledToMidi(tonic[0]) + 24) % 12;
    return held && !OUT_OF_REACH[home.mode].includes(up) ? [{ ...k, label: keyLabel(k), seventh, held }] : [];
  });
  const target = pick(rng, targets);
  // A major key and the minor key on the same note have one V7 between them.
  const list = choices(rng, target.label, targets.filter((k) => k.key !== target.key).map((k) => k.label));
  const at = (key, degree, seventh) => chordOf(key.key, key.mode, degree, 0, seventh);
  const spec = setOnStaves(rng, home, [at(home, 1), at(home, 5), at(home, 1), at(target, 5, true)], ["h", "h", "w", "w"], { barlines: [1, 2] });
  const [, leading] = target.seventh;
  const parallel = near.find((k) => k.key === target.key);
  const apart = Math.abs(M.keySignature(home.key, home.mode).count - M.keySignature(target.key, target.mode).count);
  return withNotes({
    ...asked(`This passage starts in <b>${home.label}</b> and breaks off just before a cadence in a key that is <b>not closely related</b>. Which key is it?`, spec),
    choices: list,
    answer: target.label,
    explanation: `The last chord, ${noteList(target.seventh)}, is V7 of <b>${target.label}</b>, whose leading note is ${nameWithSign(leading)}. `
      + (parallel ? `The same chord could lead to ${parallel.label}, but that key is closely related to ${home.label}. ` : "")
      + `Their key signatures are ${apart} sharps or flats apart, and closely related keys differ by one at most. ${M.spelledName(target.held)} is in both the tonic chord of ${home.label} and this V7, and links them.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
    ...ringed(found(`the leading note of ${target.label}, ${nameWithSign(leading)}`, spelledLike(spec, leading, inLast))),
    meta: { type: "modulation", form: "unrelated", key: home.key, mode: home.mode },
  }, (c) => `The V7 of <b>${c}</b> is ${noteList(targets.find((k) => k.label === c).seventh)}.`);
}

const api = { modulationQuestion, unrelatedQuestion, relatedKeys, pickHome, newSign };

export default api;
