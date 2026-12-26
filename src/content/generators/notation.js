/* content/generators/notation.js - question generators for the notation strand:
 * reading clefs, enharmonics, octave rewrites and transposition.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import notationData from "../data/notation.js";
import instrumentsData from "../data/instruments.js";
import buildTasks from "../build-tasks.js";

const { pick, newItemFromSet, choices, tieredChoices, tagsOn, taggedChoices, poolPitch, staffBlock, asked, kbBlock, a11y, aOrAn, cap, clefWalk, drawUntil, withNotes, pickByAnswer, crossedStaves, staveChoices, notExamined, indicesWhere, notesAt } = helpers;
const { ENHARM } = notationData;
const { gradeNotes, canRead } = buildTasks;
const { TRANSPOSERS } = instrumentsData;
const SCOPE = curriculum.WRITTEN_SCOPE;
const CLEFS = SCOPE[5].clefs;
const G5_TRANSPOSERS = TRANSPOSERS.filter((inst) => SCOPE[5].transposingKeys.includes(inst.key));

// One of `notes` in `clef` to name, mostly one of `added`, and four letters to choose
// from, led by what a note would be in one of `otherClefs`. Each wrong one is noted with
// where that letter really sits.
function clefRead(rng, clef, otherClefs, notes, added = notes) {
  const letters = [...new Set(notes.map((x) => x.letter))];
  const { item: n, list } = newItemFromSet(rng, notes, added, (x) => x.letter, (x) => {
    const misread = M.letterInClef(x.letter, x.octave, clef, pick(rng, otherClefs));
    return tieredChoices(rng, x.letter, [letters.filter((l) => l === misread), letters]);
  });
  const { letter, octave } = n;
  const distractors = tagsOn(list, letter, otherClefs.map((as) => [M.letterInClef(letter, octave, clef, as), "clef-anchor"]));
  return { letter, octave, n, offer: withNotes({ choices: list, answer: letter, meta: { type: "clefRead", about: [N.placeName(n, clef)], clef, letter, octave, otherClefs, distractors } },
    (picked) => placeNote(picked, n, clef)) };
}
const PLACES = ["first", "second", "third", "fourth", "fifth"];
// "on the second line up", "just below the staff"
function placeWords(n, clef) {
  const step = M.diatonic(n) - (N.topLine(clef) - 8);
  if (step >= 0 && step <= 8) return `on the ${PLACES[Math.floor(step / 2)]} ${step % 2 ? "space" : "line"} up`;
  if (step === -1 || step === 9) return `just ${step < 0 ? "below" : "above"} the staff`;
  const p = ledgerPlace(n, clef);
  return `${p.onLine ? "on" : `just ${p.side}`} the ${p.count > 1 ? `${PLACES[p.count - 1]} ` : ""}ledger line ${p.side} the staff`;
}
// Where the picked letter's nearest note to the one asked about sits.
function placeNote(picked, n, clef) {
  const at = M.diatonic(n);
  const near = [-1, 0, 1].map((o) => M.spelled(picked, 0, n.octave + o))
    .reduce((a, b) => (Math.abs(M.diatonic(b) - at) < Math.abs(M.diatonic(a) - at) ? b : a));
  return `On the ${clef} clef, the nearest <b>${picked}</b> sits ${placeWords(near, clef)}.`;
}
function readNotesQuestion(rng) {
  const c = pick(rng, SCOPE[1].clefs);
  const { letter, octave, n, offer } = clefRead(rng, c, [c === "treble" ? "bass" : "treble"], gradeNotes(1, c).all);
  const spec = { clef: c, notes: [n], accidentals: "none" };
  return {
    prompt: `Name this note on the <b>${c} clef</b>:` + staffBlock(spec),
    a11yText: a11y(`Name this note on the ${c} clef.`, spec),
    ...offer,
    explanation: `This note is <b>${letter}</b> (${letter}${octave}) on the ${c} clef.`,
    audio: () => audio.note(n),
  };
}
// How a note beyond the staff is reached: which side, how many ledger lines,
// the letter of each line counting out from the staff, and whether the note
// sits on the last line or just past it.
function ledgerPlace(n, clef) {
  const top = N.topLine(clef), bottom = top - 8, d = M.diatonic(n);
  const below = d < bottom;
  const edge = below ? bottom : top;
  const count = Math.floor(Math.abs(d - edge) / 2);
  const step = below ? -2 : 2;
  const lines = Array.from({ length: count }, (_, i) => M.fromDiatonic(edge + step * (i + 1)).letter);
  return { side: below ? "below" : "above", count, lines, edgeLetter: M.fromDiatonic(edge).letter, onLine: (d - edge) % 2 === 0 };
}

function ledgerWords(count) { return count === 1 ? "one ledger line" : `${["", "", "two", "three"][count]} ledger lines`; }

function ledgerExplanation(n, clef) {
  const p = ledgerPlace(n, clef);
  const way = p.side === "below" ? "down" : "up";
  const rest = p.onLine ? "and the note sits on the last of them" : `and the note hangs just ${p.side} the last one`;
  return `It needs ${ledgerWords(p.count)} ${p.side} the ${clef} staff. Ledger lines carry on the staff's own pattern of lines and spaces: counting ${way} from the ${p.side === "below" ? "bottom" : "top"} line (${p.edgeLetter}), the ledger lines are ${p.lines.join(", then ")}, ${rest}.`;
}

// Notes on ledger lines or past one, mostly as far from the staff as the grade adds.
function ledgerReadQuestion(rng, grade) {
  const c = pick(rng, SCOPE[grade].clefs);
  const { ledger, added } = gradeNotes(grade, c);
  const { letter, octave, n, offer } = clefRead(rng, c, [c === "treble" ? "bass" : "treble"], ledger, added);
  const spec = { clef: c, notes: [n], accidentals: "none" };
  return {
    prompt: `Name this note on the <b>${c} clef</b>:` + staffBlock(spec),
    a11yText: a11y(`Name this note on the ${c} clef.`, spec),
    ...offer,
    explanation: `This note is <b>${letter}</b> (${letter}${octave}). ${ledgerExplanation(n, c)}`,
    audio: () => audio.note(n),
  };
}

// Grade 1 sharps and flats land on black keys: no E♯, B♯, C♭ or F♭.
const BLACK_KEY_SKIPS = { 1: ["E", "B"], "-1": ["C", "F"] };

// Grade 1: an accidental lasts until the bar line, applies only to its own
// line or space, and a natural cancels it. One note of a short passage is
// asked about: one that carries the accidental, one a natural cancels, or
// one in the next bar.
function accidentalReadQuestion(rng) {
  const clef = pick(rng, SCOPE[1].clefs);
  const pool = gradeNotes(1, clef).all;
  const acc = pick(rng, [1, -1]);
  const plain = pick(rng, pool.filter((n) => !BLACK_KEY_SKIPS[acc].includes(n.letter)));
  const { letter, octave } = plain;
  const marked = M.spelled(letter, acc, octave);
  const others = pool.filter((n) => n.letter !== letter);
  const other = () => pick(rng, others);
  const situation = rng.bool() ? "carry" : pick(rng, ["cancel", "next-bar"]);
  let notes, barlines, timeSignature, asked, answer;
  if (situation === "next-bar") {
    timeSignature = "2/4";
    notes = [marked, other(), plain, other()];
    barlines = [1];
    asked = 2;
    answer = plain;
  } else {
    timeSignature = "4/4";
    const first = rng.int(0, 1);
    notes = [other(), other(), other(), situation === "carry" ? marked : plain];
    notes[first] = marked;
    barlines = [];
    asked = 3;
    answer = notes[3];
  }
  const spec = { clef, timeSignature, notes, barlines, accidentals: "bar", endBar: "final" };
  const name = (n) => M.spelledName(n);
  const sign = acc > 0 ? "sharp" : "flat";
  const why = {
    carry: `The ${sign} on the first ${letter} still applies: an accidental holds for the rest of its bar on that line or space, so this ${letter} is ${name(marked)} with no sign of its own.`,
    cancel: `The natural sign cancels the ${sign} written earlier in the bar, so this note is a plain ${letter}.`,
    "next-bar": `The bar line ends the ${sign}'s effect, so in the next bar ${letter} is plain again unless it is given its own sign.`,
  }[situation];
  const ordinal = PLACES[asked];
  const slip = {
    carry: "Look back along the bar for a sign on the same line or space.",
    cancel: "Look at the sign printed just before this note.",
    "next-bar": "The sign was written in the bar before this one. Think what a bar line does to it.",
  }[situation];
  return withNotes({
    prompt: `What is the <b>${ordinal} note</b>?` + staffBlock(spec),
    a11yText: a11y(`What is the ${ordinal} note?`, spec),
    choices: choices(rng, name(answer), [name(marked), name(plain), name(M.spelled(letter, -acc, octave))].filter((x) => x !== name(answer)), 3),
    answer: name(answer),
    explanation: `<b>${name(answer)}.</b> ${why}`,
    audio: () => audio.sequence(notes),
  }, (c) => (c === name(M.spelled(letter, -acc, octave)) ? `There is no ${acc > 0 ? "flat" : "sharp"} in this passage.` : slip));
}

// Every case of a note after a double sharp or flat on the same line or space: how far
// it is altered, whether it is in the same bar, and whether the key signature alters its
// letter. It takes a sign unless it is what is already in force.
const CANCEL_CASES = [true, false].flatMap((sameBar) => [true, false].flatMap((signed) => {
  const inForce = sameBar ? 2 : signed ? 1 : 0;
  return [0, 1, 2].map((level) => ({ level, sameBar, signed, inForce, needsSign: level !== inForce }));
}));
const NO_SIGN = "no sign";

function cancelWhy({ level, sameBar, signed, needsSign }, signs, name) {
  const [natural, single, double] = signs;
  if (sameBar) {
    return needsSign ? `The ${double} would last until the bar line. One <b>${level ? single : natural}</b> cancels it and makes this note ${name}. In older music you may see an extra natural as well.`
      : `The ${double} lasts until the bar line, so this note is ${name} with no sign of its own.`;
  }
  const after = signed ? `the key signature's ${single} applies again` : "the note is plain again";
  return `The bar line ends the ${double}, so ${after}. ${needsSign ? `To be ${name} it needs its own <b>${[natural, single, double][level]}</b>.` : `That makes it ${name}, with no sign of its own.`}`;
}

// Grade 4: a note that follows a double sharp or flat, to name as it is written or
// to choose the sign for. Many of the notes take no sign, and half of those are in the
// double's own bar, so that neither the printed sign nor the note's name settles it.
function cancelDoubleQuestion(rng) {
  const asksName = rng.bool();
  const needsSign = !rng.bool(asksName ? 0.6 : 0.4);
  const drawn = pickByAnswer(rng, CANCEL_CASES.filter((c) => c.needsSign === needsSign), (c) => (needsSign ? c.level : c.sameBar));
  const { level, sameBar, signed, inForce } = drawn;
  const clef = pick(rng, SCOPE[4].clefs);
  const dir = pick(rng, [1, -1]);
  const pool = gradeNotes(4, clef).all.filter((n) => Math.abs(M.diatonic(n) - N.middleLine(clef)) <= 4);
  const { letter, octave } = pick(rng, pool.filter((n) => !BLACK_KEY_SKIPS[dir].includes(n.letter)));
  const keySignature = signed ? pick(rng, SCOPE[4].majorKeys.map((key) => M.keySignature(key, "major"))
    .filter((sig) => M.keyAccidental(sig, letter) === dir)) : null;
  const altered = (by) => M.spelled(letter, dir * by, octave);
  const other = () => M.noteInKey(M.diatonic(pick(rng, pool.filter((n) => n.letter !== letter))), keySignature);
  const at = sameBar ? 3 : 2;
  const notes = [altered(2), other(), other(), other()];
  notes[at] = altered(level);
  const layout = { clef, ...(signed && { keySignature }), timeSignature: sameBar ? "4/4" : "2/4", barlines: sameBar ? [] : [1], accidentals: "bar", endBar: "final" };
  const signs = [0, 1, 2].map((by) => M.ACCIDENTAL_WORD[dir * by] || "natural");
  const nameAt = (by) => (by ? M.spelledName(altered(by)) : `${letter} natural`);
  const name = nameAt(level);
  const shared = {
    explanation: cancelWhy(drawn, signs, name) + (asksName ? "" : staffBlock({ ...layout, notes })),
    audio: () => audio.sequence(notes),
    meta: { about: [`cancelling ${M.spelledName(notes[0])}`] },
  };
  const slip = sameBar ? `Look back along the bar: a ${signs[2]} lasts until something cancels it or the bar ends.`
    : "The bar line comes in between. Think what it does to the sign before it, and check the key signature.";
  if (asksName) {
    return withNotes({
      ...asked(`What is the <b>${PLACES[at]} note</b>?`, { ...layout, notes }),
      choices: rng.shuffle([0, 1, 2].map(nameAt)),
      answer: name,
      ...shared,
    }, () => slip);
  }
  // Drawn at the pitch in force, the note prints no sign. The label gives only its letter,
  // as naming that pitch would show whether it needs one.
  const before = N.describe({ ...layout, endBar: undefined, barlines: [], notes: notes.slice(0, at) });
  const label = `${before} Then the marked note, ${letter}, ${sameBar ? "in the same bar" : "in the next bar"}, on the same line or space as the first.`;
  const spec = { ...layout, label, notes: notes.map((n, i) => (i === at ? { ...altered(inForce), mark: true } : n)) };
  return withNotes({
    ...asked(`The note marked * should be <b>${name}</b>. Which sign must be written before it?`, spec),
    choices: rng.shuffle([...signs, NO_SIGN]),
    answer: needsSign ? signs[level] : NO_SIGN,
    ...shared,
  }, () => slip);
}

function altoClefQuestion(rng) {
  const { letter, octave, n, offer } = clefRead(rng, "alto", ["treble", "bass"], gradeNotes(4, "alto").all);
  const spec = { clef: "alto", notes: [n], accidentals: "none" };
  return {
    prompt: `Name this note written on the <b>alto clef</b>:` + staffBlock(spec),
    a11yText: a11y("Name this note on the alto clef.", spec),
    ...offer,
    explanation: `Middle C (C4) sits on the centre line of the alto clef, so this note is <b>${letter}</b> (${letter}${octave}).`,
    audio: () => audio.note(n),
  };
}
const ENHARM_POOL = ["A", "B", "C", "D", "E", "F", "G", "A♭", "B♭", "D♭", "E♭", "G♭", "C♯", "F♯"];
// Choices led by the plain letter and, for a double accidental, the single one.
function enharmonicChoices(rng, e) {
  const from = M.parseSpelled(e.a);
  const tagged = [];
  if (from.accidental !== 0) tagged.push([poolPitch(ENHARM_POOL, M.spelled(from.letter, 0, 4)), "accidental-ignored"]);
  if (Math.abs(from.accidental) === 2) tagged.push([poolPitch(ENHARM_POOL, M.spelled(from.letter, from.accidental / 2, 4)), "double-accidental-single"]);
  const { choices: list, distractors } = taggedChoices(rng, e.b, tagged.filter(([c]) => c), ENHARM_POOL, { key: M.pitchClass });
  return { choices: list, answer: e.b, meta: { type: "enharmonic", from: e.a, about: [`enharmonics of ${M.pitchClass(e.a)}`], distractors } };
}

function enharmonicQuestion(rng) {
  const e = pick(rng, ENHARM);
  const [octA, octB] = e._oct || [4, 4];
  const noteA = M.parseSpelled(e.a, octA);
  const noteB = M.parseSpelled(e.b, octB);
  const spec = { clef: "treble", notes: [noteA, noteB], accidentals: "all" };
  return withNotes({
    prompt: `Which note is the same pitch (the <b>enharmonic equivalent</b>) as <b>${e.a}</b>?`,
    ...enharmonicChoices(rng, e),
    explanation: `<b>${e.a}</b> and <b>${e.b}</b> are enharmonic - the same key on the piano spelled differently: ${e.why}. The spelling you choose depends on the key: every major and minor scale uses one of each letter name, which sometimes forces a double accidental: a scale with G♯ and A♯ in it that needs the note just below G♯ writes F𝄪, not G.` + staffBlock(spec) + kbBlock([M.spelledToMidi(noteA), M.spelledToMidi(noteB)]),
    audio: () => audio.note(M.noteToMidi(e.play)),
  }, (c) => {
    const gap = ((M.noteToMidi(c + 4) - M.spelledToMidi(noteA)) % 12 + 18) % 12 - 6;
    return `<b>${c}</b> is ${M.semitoneCount(gap)} ${gap > 0 ? "above" : "below"} ${e.a}.`;
  });
}

const OCTAVE_MYTHS = {
  "every letter name shifts up one": "Shifting every letter by one would move the melody a 2nd, not an octave. An octave above C is C again.",
  "the key signature changes": "An octave above any note has the same letter and the same sharp or flat, so the key is the same.",
  "the intervals between the notes change": "Every note moves by the same distance, so the gaps between them do not change.",
};
// Grade 3: transposing at the octave between treble and bass clef. The point
// is that an octave shift keeps every letter name; only the register moves.
function octaveTransposeQuestion(rng) {
  if (rng.bool(0.45)) {
    const correct = "only the octave is different";
    return withNotes({
      prompt: `When a melody is transposed up or down an <b>octave</b>, what changes?`,
      choices: choices(rng, correct, Object.keys(OCTAVE_MYTHS)),
      answer: correct,
      explanation: `An octave is the 'same note higher' - the two pitches share a letter name and blend so completely they sound like one. So octave transposition leaves every letter and interval intact; only the register moves. That is exactly why a line sitting too high for the bass staff can be rewritten an octave down, or handed to the treble clef, without changing a single note name.`,
      meta: { type: "transpose" },
    }, (c) => OCTAVE_MYTHS[c]);
  }
  return octaveRewriteQuestion(rng);
}
// Four clefs: read a note in treble/bass/alto/tenor.
function fourClefQuestion(rng) {
  const clef = pick(rng, CLEFS);
  const { letter, octave, n, offer } = clefRead(rng, clef, CLEFS.filter((c) => c !== clef), gradeNotes(5, clef).all);
  const spec = { clef, notes: [n], accidentals: "none" };
  const hint = {
    treble: "the second line up is G", bass: "the second line down is F",
    alto: "the middle line is middle C", tenor: "the fourth line up is middle C",
  }[clef];
  return {
    prompt: `Name this note on the <b>${clef} clef</b>:` + staffBlock(spec),
    a11yText: a11y(`Name this note on the ${clef} clef.`, spec),
    ...offer,
    explanation: `On the ${clef} clef, ${hint}; this note is <b>${letter}</b> (${letter}${octave}).`,
    audio: () => audio.note(n),
  };
}

// Recognise a melody rewritten in another clef at the same pitch or a whole
// number of octaves away. Positions are diatonic steps (octave * 7 + letter);
// each clef's middle line anchors the range a melody may use on that stave.
const fitsClef = (positions, clef, reach) => positions.every((p) => Math.abs(p - N.middleLine(clef)) <= reach);
const OCTAVE_SHIFTS = [
  { steps: -14, label: "two octaves lower" },
  { steps: -7, label: "an octave lower" },
  { steps: 0, label: "at the same pitch" },
  { steps: 7, label: "an octave higher" },
  { steps: 14, label: "two octaves higher" },
];
function clefRewriteQuestion(rng) {
  const from = pick(rng, CLEFS);
  const to = pick(rng, CLEFS.filter((c) => c !== from));
  let positions;
  let shifts;
  // A 4-note walk spans at most 6 steps, so some octave shift always fits.
  do {
    positions = clefWalk(rng, from, 3, 4);
    shifts = OCTAVE_SHIFTS.filter((s) => fitsClef(positions.map((q) => q + s.steps), to, 6));
  } while (!shifts.length);
  const shift = pick(rng, shifts);
  const original = positions.map(M.fromDiatonic);
  const rewritten = positions.map((q) => M.fromDiatonic(q + shift.steps));
  const firstNote = (c) => N.noteName(M.fromDiatonic(positions[0] + OCTAVE_SHIFTS.find((x) => x.label === c).steps));
  const first = { clef: from, notes: original, accidentals: "none" };
  const second = { clef: to, notes: rewritten, accidentals: "none" };
  return withNotes({
    prompt: `The melody in the <b>${from} clef</b> is rewritten in the <b>${to} clef</b>. How does the rewrite compare in pitch?` + staffBlock(first) + staffBlock(second),
    a11yText: `The melody in the ${from} clef is rewritten in the ${to} clef. How does the rewrite compare in pitch? First stave: ${N.describe(first)} Second stave: ${N.describe(second)}`,
    choices: choices(rng, shift.label, OCTAVE_SHIFTS.map((s) => s.label)),
    answer: shift.label,
    explanation: `The first note is <b>${N.noteName(original[0])}</b> in the ${from} clef and <b>${N.noteName(rewritten[0])}</b> in the ${to} clef, so the rewrite sits <b>${shift.label}</b>. Anchor each clef on middle C (C4) to compare: a note can look higher on one stave and still sound lower.`,
    audio: () => audio.sequencePair(original, rewritten),
  }, (c) => `${cap(c)}, the rewrite would start on <b>${firstNote(c)}</b>, since the original starts on ${N.noteName(original[0])}. Middle C is C4.`);
}

// A treble melody and a bass-clef version of it: an exact octave lower, at another
// octave, or an octave lower with one note changed. The melody is one that every
// version keeps within the grade's ledger lines, so that how high it sits is no clue.
const OCTAVE_REWRITES = [
  ...OCTAVE_SHIFTS.filter((s) => s.steps <= 0)
    .map((s) => ({ steps: s.steps, label: `the same melody ${s.label}`, changed: false })),
  { steps: -7, changed: true, label: "not the same melody: a note has changed" },
];
function octaveRewriteQuestion(rng) {
  const positions = drawUntil(() => clefWalk(rng, "treble", 6, 6),
    (walk) => OCTAVE_REWRITES.every(({ steps }) => canRead(3, "bass", walk.map((q) => M.fromDiatonic(q + steps)))));
  const r = pick(rng, OCTAVE_REWRITES);
  const shifted = positions.map((q) => q + r.steps);
  let changed = -1;
  if (r.changed) {
    changed = rng.int(1, 3);
    shifted[changed] += pick(rng, [-1, 1]);
  }
  const melody = positions.map(M.fromDiatonic);
  const rewrite = shifted.map(M.fromDiatonic);
  const treble = { clef: "treble", notes: melody };
  const bass = { clef: "bass", notes: rewrite };
  const names = (ns) => ns.map(N.noteName).join(" ");
  let why;
  if (r.changed) {
    why = `Note ${changed + 1} should be <b>${N.noteName(M.fromDiatonic(positions[changed] - 7))}</b> but is written as ${N.noteName(rewrite[changed])}: an octave transposition keeps every letter name, so one wrong letter means a different melody.`;
  } else {
    why = `${names(melody)} has become ${names(rewrite)}: every letter name is kept and only the octave number moves, so this is <b>${r.label}</b>. Middle C (C4) sits one ledger line above the bass staff and one below the treble staff; use it to compare the two clefs.`;
  }
  const rewriteNote = (c) => {
    const x = OCTAVE_REWRITES.find((o) => o.label === c);
    if (x.changed) return "Name the notes of each staff in turn: every letter matches.";
    if (r.changed && x.steps === r.steps) return "The first note fits that, but compare every note, not only the first.";
    return `The rewrite would then start on <b>${N.noteName(M.fromDiatonic(positions[0] + x.steps))}</b>, since the original starts on ${N.noteName(melody[0])}. Middle C is C4.`;
  };
  return withNotes({
    prompt: `The melody on the treble staff is rewritten in the bass clef. What is the rewrite?` + staffBlock(treble) + staffBlock(bass),
    a11yText: `The melody on the treble staff is rewritten in the bass clef. What is the rewrite? First stave: ${N.describe(treble)} Second stave: ${N.describe(bass)}`,
    choices: choices(rng, r.label, OCTAVE_REWRITES.map((x) => x.label)),
    answer: r.label,
    explanation: why,
    audio: () => audio.sequencePair(melody, rewrite),
    meta: { type: "transpose" },
  }, rewriteNote);
}
// Written-note choices led by the note transposed the wrong way, if `pool` has it.
function transposerChoices(rng, inst, concert, written, pool) {
  const answer = M.spelledName(written);
  const wrongWay = poolPitch(pool, M.transpose(concert, inst.number, inst.quality, -1));
  const { choices: list, distractors } = taggedChoices(rng, answer, wrongWay ? [[wrongWay, "transposer-direction"]] : [], pool, { key: M.pitchClass });
  return {
    choices: list, answer,
    meta: { type: "transposer", instrument: inst.name, transposingKey: inst.key, concert: M.spelledName(concert, { unicode: false }), number: inst.number, quality: inst.quality, distractors },
  };
}

function transposeInstrumentQuestion(rng) {
  const inst = pick(rng, G5_TRANSPOSERS);
  // Written pitch is the interval ABOVE concert (sound is below written).
  const writtenFor = (note) => M.transpose(note, inst.number, inst.quality, +1);
  const concerts = ["C", "D", "E", "F", "G", "A", "Bb", "Eb"].map((note) => M.parseSpelled(note, 4));
  const concert = pick(rng, concerts);
  const written = writtenFor(concert);
  // Each wrong note is the one to write for another concert note.
  const pool = concerts.map((note) => M.spelledName(writtenFor(note)));
  return withNotes({
    prompt: `A <b>${inst.name}</b> ${inst.blurb}. To sound concert <b>${M.spelledName(concert)}</b>, what note must be <i>written</i> for the player?`,
    ...transposerChoices(rng, inst, concert, written, pool),
    explanation: `Since the instrument sounds lower than written, you write <i>higher</i> by the same interval: a ${inst.quality} ${M.ordinal(inst.number)} above ${M.spelledName(concert)} is <b>${M.spelledName(written)}</b>. Transposing instruments exist because 18th-century horns and trumpets were built for a single key and changed key by swapping crooks (extra lengths of tubing), while clarinettists switched between instruments in C, B♭ and A. Either way the fingering for a written note stayed the same, and when valves and keywork arrived, the notation convention stayed too.`,
  }, (c) => `Written <b>${c}</b> on this instrument would sound ${M.spelledName(M.transpose(M.parseSpelled(c), inst.number, inst.quality, -1))}.`);
}

// Transpose a single note up or down by the interval of one of the grade's instruments.
const ODD_NAMES = ["E#", "B#", "Cb", "Fb"];
const TRANSPOSED_ROOTS = ["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "Ab", "F#", "C#"];
function transposeIntervalQuestion(rng) {
  const pool = [...TRANSPOSED_ROOTS, "Db", "G#"];
  const { number: num, quality: qual } = pickByAnswer(rng, G5_TRANSPOSERS, (x) => x.number);
  const { root, dir, result } = drawUntil(() => {
    const from = M.parseSpelled(pick(rng, TRANSPOSED_ROOTS), 4);
    const way = rng.bool() ? 1 : -1;
    return { root: from, dir: way, result: M.transpose(from, num, qual, way) };
  }, (drawn) => pool.some((name) => M.sameName(M.parseSpelled(name), drawn.result)));
  const word = dir === 1 ? "up" : "down";
  // Two letters, each with the same two signs, so that neither counting letters nor
  // judging the size by ear is enough alone.
  const grids = [1, -1].flatMap((alter) => [1, -1].map((step) => {
    const letters = [result, M.fromDiatonic(M.diatonic(result) + step)];
    return letters.flatMap((n) => [result.accidental, result.accidental + alter].map((sign) => M.spelled(n.letter, sign, n.octave)));
  })).filter((grid) => grid.every((n, i) => Math.abs(n.accidental) < 2 && !ODD_NAMES.includes(M.spelledName(n, { unicode: false }))
    && grid.every((other, j) => i === j || !M.soundsAs(n, other))));
  // Show the two notes in ascending order so the staff reads naturally.
  const [lo, hi] = dir === 1 ? [root, result] : [result, root];
  const spec = { clef: "treble", notes: [lo, hi] };
  return withNotes({
    prompt: `Transpose <b>${M.spelledName(root)}</b> <b>${word}</b> by ${aOrAn(qual)} <b>${qual} ${M.ordinal(num)}</b>. What is the new note?`,
    choices: grids.length ? rng.shuffle(pick(rng, grids).map((n) => M.spelledName(n)))
      : choices(rng, M.spelledName(result), pool, 4, { excludeEnharmonic: true }),
    answer: M.spelledName(result),
    explanation: `A ${qual} ${M.ordinal(num)} ${word} from ${M.spelledName(root)} is <b>${M.spelledName(result)}</b> - count ${num} letter names ${word}, then adjust the accidental for the exact quality.` + staffBlock(spec),
  }, (c) => {
    const near = [3, 4, 5].map((octave) => M.parseSpelled(c, octave)).filter((x) => (M.spelledToMidi(x) - M.spelledToMidi(root)) * dir >= 0)
      .sort((a, b) => (M.spelledToMidi(a) - M.spelledToMidi(b)) * dir)[0];
    const iv = near && M.interval(root, near);
    return iv && iv.number > 1 && `From ${M.spelledName(root)} ${word} to <b>${c}</b> is ${iv.number} letter names and ${M.semitoneCount(iv.semitones)}.`;
  });
}

// Beamed groups to judge the stems of, as steps from the middle line with leaps of
// up to a 5th. Each has notes both sides of the line, one side reaching further.
const STEPS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
const within = (from, leap) => STEPS.filter((p) => p !== from && Math.abs(p - from) <= leap);
function beamedGroups(size) {
  let groups = STEPS.map((p) => [p]);
  while (groups[0].length < size) groups = groups.flatMap((g) => within(g[g.length - 1], 4).map((p) => [...g, p]));
  return groups.filter((g) => Math.min(...g) < 0 && Math.max(...g) > 0 && Math.min(...g) + Math.max(...g));
}
const BEAMED = { 2: beamedGroups(2), 4: beamedGroups(4) };

// The side of the middle line the furthest note is on, and the side the notes
// average out to, which a learner may take for the rule.
const sidesOf = (group) => [Math.min(...group) + Math.max(...group), group.reduce((a, b) => a + b)].map(Math.sign).join();

// Two crotchets and a beamed beat, in any order. No crotchet is on the middle
// line, where its stem may go either way.
function stemQuestion(rng) {
  const clef = pick(rng, SCOPE[1].clefs);
  const size = pick(rng, [2, 4]);
  const group = pickByAnswer(rng, BEAMED[size], sidesOf);
  const crotchets = (from, count) => {
    const out = [];
    while (out.length < count) out.push(from = pick(rng, within(from, 3).filter((p) => p)));
    return out;
  };
  const before = rng.int(0, 2);
  const places = [...crotchets(group[0], before).reverse(), ...group, ...crotchets(group[size - 1], 2 - before)];
  const beamed = group.map((_, i) => before + i);
  const single = pick(rng, indicesWhere(places, (_, i) => !beamed.includes(i)));
  const notes = places.map((p, i) => ({ ...M.fromDiatonic(N.middleLine(clef) + p), duration: !beamed.includes(i) ? "q" : size === 2 ? "8" : "16" }));
  const wayOf = (which) => N.stemWay(which.map((i) => [notes[i]]), clef);
  const right = notes.map((_, i) => wayOf(beamed.includes(i) ? beamed : [i]));
  const turn = (which) => (ways) => ways.map((way, i) => (!which.includes(i) ? way : way === "up" ? "down" : "up"));
  const groupWay = wayOf(beamed);
  const [furthest, side] = groupWay === "up" ? [Math.min(...group), "below"] : [Math.max(...group), "above"];
  return notExamined(staveChoices(rng, {
    prompt: "In which bar do <b>all the stems</b> point the right way?",
    explanation: `In the beamed group, <b>${N.noteName(notes[before + group.indexOf(furthest)])}</b> is furthest from the middle line. It is ${side} the line, so every stem in the group points <b>${groupWay}</b>. `
      + "Each note on its own has its stem down if it is above the middle line and up if it is below.",
    audio: () => audio.sequence(notes),
  }, crossedStaves(rng, [
    [{ change: turn(beamed), note: "Find the beamed note furthest from the middle line. Which side is it on? The whole group follows it." }],
    [{ change: turn([single]), note: `Look at ${notesAt([single])}. Is it above or below the middle line?` }],
  ], right, (ways) => ({
    clef, timeSignature: "3/4", beams: [[before, before + size - 1]], notes: notes.map((n, i) => ({ ...n, stem: ways[i] })),
  }))));
}

const api = { stemQuestion, placeWords, fitsClef, OCTAVE_SHIFTS, G5_TRANSPOSERS, BLACK_KEY_SKIPS, readNotesQuestion, ledgerReadQuestion, accidentalReadQuestion, cancelDoubleQuestion,
  ledgerPlace, ledgerWords, ledgerExplanation, altoClefQuestion, enharmonicQuestion, octaveTransposeQuestion, fourClefQuestion, clefRewriteQuestion,
  transposeInstrumentQuestion, transposeIntervalQuestion };

export default api;
