/* content/generators/harmony.js - question generators for the harmony strand:
 * triads, chords and inversions, cadences, figured bass, sevenths, modulation
 * and chromatic chords.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import chordsData from "../data/chords.js";
import buildTasks from "../build-tasks.js";
import fourParts from "../four-parts.js";

const { pick, itemFromSet, pickByAnswer, choices, tieredChoices, crossed, crossedChoices, misspelt, taggedChoices, tagsOn, staveChoices, asked, staffBlock, a11y, keyName, aOrAn, cap,
  noteList, stack, placeFrom, TREBLE_CHORD_FLOOR, resolving, triadDegrees,
  withNotes, asExtra } = helpers;
const { pickScopeKey, pickGradeKey, scopeChords, placeInAClef } = buildTasks;
const { setChords, grandStaff } = fourParts;
const SCOPE = curriculum.WRITTEN_SCOPE;
const { CADENCES, CADENCE_PAIRS, FIGURED, SUSPENSIONS, DIATONIC_SEVENTHS, CHROMATIC_CHORDS, AUG_SIXTHS } = chordsData;

const majorNumeral = (degree) => M.romanNumeral("C", "major", degree);
const G4_CHORDS = scopeChords(4);
function triadFunctionQuestion(rng) {
  const { key, mode, label: k } = pickGradeKey(rng, 4);
  const roman = (d) => M.romanNumeral(key, mode, d);
  const degree = pick(rng, G4_CHORDS.degrees);
  const { clef, notes } = placeInAClef(rng, 4, M.triad(key, mode, degree, 0));
  const correct = M.degreeName(degree);
  const names = notes.map((n) => M.spelledName(n)).join("-");
  const all = G4_CHORDS.degrees.map((d) => `${roman(d)} ${M.degreeName(d)} ${noteList(M.triad(key, mode, d, 0))}`).join(", ");
  const spec = { clef, notes: [notes] };
  return withNotes({
    prompt: `In <b>${k}</b>, which triad is this?` + staffBlock(spec),
    a11yText: a11y(`In ${k}, name this triad by function.`, spec),
    choices: choices(rng, correct, G4_CHORDS.degrees.map((d) => M.degreeName(d))),
    answer: correct,
    explanation: `This is <b>${names}</b> on degree ${degree} - the <b>${correct}</b> triad (chord ${roman(degree)}). The primary triads of ${k} are ${all}.`
      + (mode === "minor" ? " The dominant takes the raised 7th of the harmonic minor, which makes it a major chord." : ""),
    audio: () => audio.chord(notes),
    meta: { about: [`${k} ${correct} triad`], partlyShows: [k] },
  }, (c) => `The <b>${c}</b> triad of ${k} is ${noteList(M.triad(key, mode, M.DEGREE_NAMES.indexOf(c) + 1, 0))}.`);
}

// A major or minor triad in root position with its 3rd made minor or major.
function withOtherThird(triad) {
  const [root, third, fifth] = triad;
  return [root, M.transpose(root, 3, M.interval(root, third).quality === "major" ? "minor" : "major"), fifth];
}

// Grades 1-3: the tonic triad - the chord built on the key note. Asked from
// the key name alone (no staff), so it tests construction, not note-reading.
// Every choice starts on the key note, so its letter alone is not enough, and
// has the notes of a major or minor triad, so none looks wrong by itself. The
// wrong ones come from the key of the other mode, have the notes of an
// inversion, or both.
function tonicTriadQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const t = M.triad(key, mode, 1, 0);
  const correct = noteList(t);
  const [root, third, fifth] = t;

  const scale = M.keyScale(key, mode, 4);
  const otherMode = M.keyScale(key, mode === "major" ? "minor" : "major", 4);
  // Each inversion has a 4th, above the degree `below`.
  const { degrees, below } = pick(rng, [{ degrees: [1, 4, 6], below: 1 }, { degrees: [1, 3, 6], below: 3 }]);
  const version = (otherKey, inverted) => (inverted ? degrees : [1, 3, 5]).map((d) => (otherKey ? otherMode : scale)[d - 1]);
  const name = M.spelledName;
  const outside = [3, 6].map((d) => name(otherMode[d - 1]));
  const hint = (list) => {
    const stray = list.find((n) => outside.includes(n));
    return stray ? `<b>${stray}</b> is not in the scale of ${label}. Check each note against the key signature.`
      : `From ${name(scale[below - 1])} up to ${name(scale[below + 2])} is a 4th. Stack one 3rd on another instead.`;
  };
  const spec = { clef: "treble", notes: [t] };
  return withNotes({
    prompt: `Which three notes form the <b>tonic triad</b> of <b>${label}</b>?`,
    choices: rng.shuffle(crossed(rng, version).map(noteList)),
    answer: correct,
    explanation: `Build it on the key note: degree 1 (${M.spelledName(root)}), then a 3rd (${M.spelledName(third)}) and a 5th (${M.spelledName(fifth)}) stacked above - <b>${correct}</b>. 'Triad' is from Greek <i>trias</i>, a group of three. Stacked 3rds organise tonal triads and 7th chords, while other traditions and later styles also use suspended, quartal, added-note and cluster sonorities.` + staffBlock(spec),
    audio: () => audio.chord(t),
    meta: { type: "triad", about: [`${label} tonic triad`] },
  }, (c) => hint(c.split("-")));
}

const positionWhy = (inversion, bass) => `with <b>${bass}</b> in the bass, so it is in ${M.CHORD_POSITIONS[inversion].words}`;
const G5_CHORDS = scopeChords(5);
function chordIdQuestion(rng) {
  const { key, mode, label: k } = pickGradeKey(rng, 5);
  const { degrees, inversions } = G5_CHORDS;
  const roman = Object.fromEntries(degrees.map((d) => [d, M.romanNumeral(key, mode, d)]));
  const degree = pick(rng, degrees);
  const inv = pick(rng, inversions);
  const { clef, notes } = placeInAClef(rng, 5, M.triad(key, mode, degree, inv));
  const label = (d, iv) => roman[d] + M.CHORD_POSITIONS[iv].letter;
  const all = degrees.flatMap((d) => inversions.map((iv) => [d, iv]));
  const correct = label(degree, inv);
  const spec = { clef, keySignature: M.keySignature(key, mode), notes: [notes] };
  const bass = M.spelledName(notes[0]);
  const bassDegree = triadDegrees(degree)[inv];
  const tagged = inversions.filter((iv) => iv !== inv).map((iv) => [label(degree, iv), "inversion-bass"]);
  if (inv > 0 && roman[bassDegree]) tagged.unshift([label(bassDegree, 0), "root-vs-bass"]);
  const list = crossedChoices(rng, [degree, inv], all, ([d, iv]) => label(d, iv), () => choices(rng, correct, all.map(([d, iv]) => label(d, iv))));
  return withNotes({
    prompt: `In <b>${k}</b>, name this chord by its Roman numeral and its position, <b>a</b>, <b>b</b> or <b>c</b>.` + staffBlock(spec),
    a11yText: a11y(`In ${k}, name this chord by its Roman numeral and its position, a, b or c.`, spec),
    choices: list,
    answer: correct,
    meta: { type: "chordId", numeral: roman[degree], inversion: inv, bassNumeral: roman[bassDegree] || null, distractors: tagsOn(list, correct, tagged) },
    explanation: `It is the triad on degree ${degree} (<b>${roman[degree]}</b>) ${positionWhy(inv, bass)}: <b>${correct}</b>.`,
    audio: () => audio.chord(notes),
  }, (c) => {
    const chord = M.triad(key, mode, ...all.find(([d, iv]) => label(d, iv) === c));
    return `<b>${c}</b> is ${noteList(chord)}, with ${M.spelledName(chord[0])} in the bass.`;
  });
}

// Cadence identification from the two chords given.
const CADENCE_KEYS = SCOPE[5].cadenceKeys;
const INTERRUPTED = CADENCES.find((c) => c.name === "interrupted");
const G5_CADENCES = CADENCES.filter((c) => SCOPE[5].cadences.includes(c.name));
const BEYOND_G5_EXTRA = "An extra that goes past what Grade 5 asks for, as a look ahead.";
const BEYOND_G5_CHOICE = "The choices include the interrupted cadence, which goes past what Grade 5 asks for.";
// The chords, as degrees, that lead well to the first chord of a cadence.
const LEADS_TO = { 1: [4, 5], 2: [1, 4], 4: [1], 5: [1, 2, 4] };
const FOUR_PART_SHARE = 0.7;
// The cadence at the end of a line of chords in four parts.
function inFourParts(rng, key, sig, prog) {
  const [lead, first, last] = setChords(rng, key, [pick(rng, LEADS_TO[prog[0]]), ...prog]);
  return grandStaff([{ notes: lead, duration: "h" }, { notes: first, duration: "h" }, { notes: last, duration: "w" }], sig,
    { timeSignature: "4/4", barlines: [1], endBar: "final" });
}
function cadenceQuestion(rng, c, pool) {
  const key = pick(rng, CADENCE_KEYS);
  const prog = c.approaches ? [pick(rng, c.approaches), c.prog[1]] : c.prog;
  const chord1 = M.triad(key, "major", prog[0], 0);
  const chord2 = M.triad(key, "major", prog[1], 0);
  const sig = M.keySignature(key, "major");
  const full = rng.bool(FOUR_PART_SHARE);
  const spec = full ? inFourParts(rng, key, sig, prog) : { clef: "treble", keySignature: sig, notes: [chord1, chord2] };
  const ask = full ? "which cadence do the last two chords make?" : "which cadence is this?";
  const [r1, r2] = prog.map(majorNumeral);
  return {
    prompt: `In <b>${key} major</b>, ${ask}` + staffBlock(spec),
    a11yText: a11y(`In ${key} major, ${ask}`, spec),
    choices: choices(rng, c.name, pool.map((x) => x.name)),
    answer: c.name,
    meta: { type: "cadence", key, about: [`${c.name} cadence in ${key} major`], practised: { cadence: c.name } },
    explanation: `${r1} - ${r2} is ${aOrAn(c.name)} <b>${c.name} cadence</b>: ${c.why}.${full ? ` The two chords are ${noteList(chord1)} and ${noteList(chord2)}, with their roots in the bass.` : ""} ${c.nameNote}`,
    audio: () => audio.events(full ? staffSound.soundOf(spec) : resolving(chord1, chord2)),
  };
}
function g5CadenceQuestion(rng) {
  return cadenceQuestion(rng, pick(rng, G5_CADENCES), G5_CADENCES);
}
const beyondGrade5 = (q, note = BEYOND_G5_EXTRA) => asExtra(q, "Beyond Grade 5", note);
// The note is the same whatever the answer: showing it only on an interrupted
// cadence would give the answer away.
function interruptedCadenceQuestion(rng) {
  const target = rng.bool(1 / 3) ? INTERRUPTED : pick(rng, G5_CADENCES);
  return beyondGrade5(cadenceQuestion(rng, target, CADENCES), BEYOND_G5_CHOICE);
}

// Choosing chords for the last two melody notes of a phrase (C, G, D, F
// major). Any cadence a Grade 5 answer may use can be the target. The
// distractors are only pairs that cannot harmonise the melody, so no other
// valid answer is ever on offer.
const G5_CADENCE_PAIRS = CADENCE_PAIRS.filter((c) => SCOPE[5].cadences.includes(c.name));
const CHORD_PAIRS = G5_CHORDS.degrees.flatMap((a) => G5_CHORDS.degrees.filter((b) => b !== a).map((b) => [a, b]));
const harmonises = (pair, mel) => triadDegrees(pair[0]).includes(mel[0]) && triadDegrees(pair[1]).includes(mel[1]);
const pairLabel = (pair) => pair.map(majorNumeral).join(" - ");
const isCadencePair = (pair) => G5_CADENCE_PAIRS.some((c) => c.chords.join() === pair.join());
function nearest(note, from) {
  const target = M.spelledToMidi(from);
  const distance = (n) => Math.abs(M.spelledToMidi(n) - target);
  return [-1, 0, 1].map((d) => M.spelled(note.letter, note.accidental, note.octave + d))
    .reduce((a, b) => (distance(b) < distance(a) ? b : a));
}
function cadenceHarmonyQuestion(rng) {
  const key = pick(rng, CADENCE_KEYS);
  const c = pick(rng, G5_CADENCE_PAIRS);
  const degs = [pick(rng, triadDegrees(c.chords[0])), pick(rng, triadDegrees(c.chords[1]))];
  const sc = M.scale(key, "major");
  const first = sc[degs[0] - 1];
  const mel = [first, nearest(sc[degs[1] - 1], first)];
  const correct = pairLabel(c.chords);
  const fails = CHORD_PAIRS.filter((p) => !harmonises(p, degs));
  const alsoFit = G5_CADENCE_PAIRS.filter((o) => o !== c && harmonises(o.chords, degs)).map((o) => pairLabel(o.chords));
  const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: mel };
  const chord1 = M.triad(key, "major", c.chords[0], 0);
  const chord2 = M.triad(key, "major", c.chords[1], 0);
  const [m1, m2] = mel.map((n) => M.spelledName(n));
  return withNotes({
    prompt: `These are the last two notes of a melody in <b>${key} major</b>. Which pair of chords harmonises the cadence?` + staffBlock(spec),
    a11yText: a11y(`The last two melody notes of a phrase in ${key} major: ${M.spelledName(mel[0], { unicode: false })} then ${M.spelledName(mel[1], { unicode: false })}. Choose the chord pair that harmonises the cadence.`, spec),
    choices: tieredChoices(rng, correct, [fails.filter(isCadencePair).map(pairLabel), fails.map(pairLabel)]),
    answer: correct,
    meta: { type: "cadenceChords", key },
    explanation: `${m1} belongs to chord ${majorNumeral(c.chords[0])} and ${m2} to chord ${majorNumeral(c.chords[1])}, so <b>${correct}</b> harmonises both notes and makes ${aOrAn(c.name)} ${c.name} cadence.`
      + (alsoFit.length ? ` ${alsoFit.join(" or ")} would also fit these two notes.` : "")
      + " Each other choice has a chord that does not contain the melody note above it.",
    audio: () => audio.events(resolving(chord1, chord2)),
  }, (c) => {
    const pair = CHORD_PAIRS.find((x) => pairLabel(x) === c);
    const i = triadDegrees(pair[0]).includes(degs[0]) ? 1 : 0;
    return `Chord <b>${majorNumeral(pair[i])}</b> is ${noteList(M.triad(key, "major", pair[i], 0))}, which does not contain the ${i ? "second" : "first"} note, ${[m1, m2][i]}.`;
  });
}

// Dominant 7th and its inversions, plus ii7 - chord identification.
function figuredBassQuestion(rng) {
  const f = pick(rng, FIGURED);
  const sameSize = FIGURED.filter((x) => x.size === f.size);
  const contHist = ` Figured bass developed in early 17th-century Italy for Baroque continuo: the keyboard player (harpsichordist or organist) improvised the middle harmonies from a bass line and these chord-number shorthand symbols, without a fully written-out part.`;
  // "Which symbol is a 7th chord in root position?" would name its own answer, 7.
  if (f.fig === "7" || rng.bool()) {
    return withNotes({
      prompt: `In figured bass, what does the figure <b>${f.fig}</b> indicate?`,
      choices: tieredChoices(rng, f.inv, [sameSize.map((x) => x.inv), FIGURED.map((x) => x.inv)]),
      answer: f.inv,
      explanation: `<b>${f.fig}</b> indicates a <b>${f.inv}</b>. The figures count the intervals above the bass note.${contHist}`,
    }, (c) => `${cap(aOrAn(c))} <b>${c}</b> is figured ${FIGURED.find((x) => x.inv === c).fig}.`);
  }
  return withNotes({
    prompt: `Which figured-bass symbol indicates a <b>${f.inv}</b>?`,
    choices: choices(rng, f.fig, FIGURED.map((x) => x.fig)),
    answer: f.fig,
    explanation: `A ${f.inv} is figured <b>${f.fig}</b>.${contHist}`,
  }, (c) => `<b>${c}</b> means a ${FIGURED.find((x) => x.fig === c).inv}.`);
}

const V7_LABELS = ["V7", "V7b (first inversion)", "V7c (second inversion)", "V7d (third inversion)"];
const SEVENTH_FIGURES = ["7", "6/5", "4/3", "4/2"];
const CHORD_MEMBER = ["root", "3rd", "5th", "7th"];
function dominant7thQuestion(rng) {
  const { label } = pickScopeKey(rng, 6);
  const inv = pick(rng, [0, 1, 2, 3]);
  const labels = V7_LABELS;
  const figures = SEVENTH_FIGURES;
  const correct = labels[inv];
  return withNotes({
    prompt: `In <b>${label}</b>, a dominant 7th chord is shown with figured bass <b>${figures[inv]}</b>. Which inversion is it?`,
    choices: choices(rng, correct, labels),
    answer: correct,
    explanation: `The figure <b>${figures[inv]}</b> on a dominant 7th means <b>${correct}</b>. V7 has four notes, so it has four positions (root, 1st, 2nd, 3rd inversion).`,
  }, (c) => `<b>${c}</b> is figured ${figures[labels.indexOf(c)]}.`);
}

// Supertonic 7th (ii7): Grade 6 covers root position (figure 7) and first
// inversion (figure 6/5) only. It is asked beside the dominant 7th in the same
// two positions, which is sometimes the answer, so that every choice can be right.
function supertonic7thQuestion(rng) {
  const byFigure = rng.bool();
  // A figure for the dominant 7th of a minor key needs an accidental, which Grade 7 adds.
  const { key, mode, label: k } = pickScopeKey(rng, 6, { majorOnly: byFigure });
  const chordOf = (degree, inv) => {
    const numeral = degree === 5 ? "V7" : mode === "minor" ? "iiø7" : "ii7";
    return { degree, inv, notes: M.seventh(key, mode, degree, inv), label: `${numeral}${["", "b"][inv]} (${["root position", "first inversion"][inv]})` };
  };
  const all = [2, 5].flatMap((degree) => [0, 1].map((inv) => chordOf(degree, inv)));
  const c = pick(rng, all);
  const bass = M.spelledName(c.notes[0]);
  const spec = byFigure
    ? { clef: "bass", keySignature: M.keySignature(key, mode), notes: placeFrom([c.notes[0]], M.spelled("D", 0, 3)) }
    : { clef: "treble", keySignature: M.keySignature(key, mode), notes: [c.notes] };
  const ask = byFigure ? `this bass note is figured <b>${SEVENTH_FIGURES[c.inv]}</b>. Which 7th chord does it call for?`
    : "which 7th chord is this, and in which position?";
  const byLabel = new Map(all.map((x) => [x.label, x]));
  return withNotes({
    ...asked(`In <b>${k}</b>, ${ask}`, spec),
    choices: rng.shuffle([...byLabel.keys()]),
    answer: c.label,
    explanation: `The notes are ${noteList(c.notes)}, with <b>${bass}</b> in the bass. Stacked in 3rds they stand on ${M.spelledName(M.seventh(key, mode, c.degree, 0)[0])}, degree ${c.degree} of ${k}, so this is the ${c.degree === 2 ? "supertonic" : "dominant"} 7th, <b>${c.label}</b>, figured ${SEVENTH_FIGURES[c.inv]}.`
      + (c.degree === 2 ? " It usually leads to V." : ""),
    audio: () => audio.chord(c.notes),
  }, (label) => `<b>${label}</b> is ${noteList(byLabel.get(label).notes)}, with ${M.spelledName(byLabel.get(label).notes[0])} in the bass.`);
}

// Dominant 7th read from the notes on the stave rather than from its figure.
function dominant7thNotationQuestion(rng) {
  const { key, mode, label: k } = pickScopeKey(rng, 6);
  const inv = rng.int(0, 3);
  const notes = placeFrom(M.seventh(key, mode, 5, inv), TREBLE_CHORD_FLOOR);
  const spec = { clef: "treble", keySignature: M.keySignature(key, mode), notes: [notes] };
  return withNotes({
    prompt: `This is the dominant 7th of <b>${k}</b>. Which position is it in?` + staffBlock(spec),
    a11yText: a11y(`The dominant 7th of ${k}. Which position is it in?`, spec),
    choices: choices(rng, V7_LABELS[inv], V7_LABELS),
    answer: V7_LABELS[inv],
    explanation: `The lowest note, <b>${M.spelledName(notes[0])}</b>, is the chord's ${CHORD_MEMBER[inv]}, so this is <b>${V7_LABELS[inv]}</b>, figured ${SEVENTH_FIGURES[inv]}. Read the bass first: root, 3rd, 5th or 7th in the bass gives positions a, b, c and d.`,
    audio: () => audio.chord(notes),
  }, (c) => {
    const i = V7_LABELS.indexOf(c);
    return `<b>${c}</b> has the ${CHORD_MEMBER[i]}, ${M.spelledName(M.seventh(key, mode, 5, i)[0])}, in the bass.`;
  });
}

// The figure a bass note carries for a diatonic chord in a key: the usual
// shorthand, plus an accidental on any note the key signature does not give.
// An accidental standing alone means the 3rd above the bass.
const SHORTHAND = { 3: [[], [6], [6, 4]], 4: [[7], [6, 5], [4, 3], [4, 2]] };
function figureFor(notes, inversion, sig) {
  const bass = notes[0];
  const items = SHORTHAND[notes.length][inversion].map((n) => ({ n, acc: "" }));
  notes.slice(1).forEach((note) => {
    if (note.accidental === M.keyAccidental(sig, note.letter)) return;
    const n = ((M.LETTERS.indexOf(note.letter) - M.LETTERS.indexOf(bass.letter) + 7) % 7) + 1;
    const acc = note.accidental === 0 ? "♮" : M.ACCIDENTAL[String(note.accidental)];
    const item = items.find((x) => x.n === n);
    if (item) item.acc = acc;
    else items.push({ n, acc, bare: n === 3 });
  });
  return items.sort((a, b) => b.n - a.n).map((x) => (x.bare ? x.acc : x.acc + x.n)).join("/");
}

const POSITION_LETTER = ["", "b", "c", "d"];
const FIGURED_CHORDS = {
  major: [[1, "I"], [2, "ii"], [4, "IV"], [5, "V"], [6, "vi"], [5, "V7"], [2, "ii7"]],
  minor: [[1, "i"], [4, "iv"], [5, "V"], [6, "VI"], [5, "V7"]],
};
function figuredChordsIn(key, mode) {
  const sig = M.keySignature(key, mode);
  return FIGURED_CHORDS[mode].flatMap(([degree, roman]) => Array.from({ length: roman.endsWith("7") ? 4 : 3 }, (_, inv) => {
    const notes = roman.endsWith("7") ? M.seventh(key, mode, degree, inv) : M.triad(key, mode, degree, inv);
    return { notes, inv, label: roman + POSITION_LETTER[inv], roman, figure: figureFor(notes, inv, sig) };
  }));
}

// Grade 7: a bass note and its figure, in a key, name the chord - the step
// before realising a figured bass in four parts.
function figuredBassInKeyQuestion(rng) {
  const { key, mode, label: k } = pickScopeKey(rng, 7);
  const all = figuredChordsIn(key, mode);
  const { item: c, list } = itemFromSet(rng, all, pick(rng, all), (x) => x.label, (own) => {
    const sameBass = all.filter((x) => x.notes[0].letter === own.notes[0].letter);
    const sameRoot = all.filter((x) => x.roman === own.roman);
    return tieredChoices(rng, own.label, [sameBass, sameRoot, all].map((tier) => tier.map((x) => x.label)));
  });
  const sig = M.keySignature(key, mode);
  const [bass] = placeFrom([c.notes[0]], M.spelled("D", 0, 3));
  const spec = { clef: "bass", keySignature: sig, notes: [bass] };
  const shown = c.figure || "no figure";
  const altered = c.notes.slice(1).find((n) => n.accidental !== M.keyAccidental(sig, n.letter));
  return withNotes({
    prompt: `In <b>${k}</b>, this bass note is figured <b>${shown}</b>. Which chord does it call for?` + staffBlock(spec),
    a11yText: a11y(`In ${k}, a bass note figured ${shown}. Which chord does it call for?`, spec),
    choices: list,
    answer: c.label,
    explanation: `Counting up from <b>${M.spelledName(c.notes[0])}</b>, the figure ${c.figure || "(none means 5/3)"} gives ${noteList(c.notes)}: <b>${c.label}</b>, with its ${CHORD_MEMBER[c.inv]} in the bass.`
      + (altered ? ` The accidental in the figure raises ${M.spelledName(altered)}, the leading note of ${k}, which the key signature does not give.` : ""),
    audio: () => audio.chord(c.notes),
  }, (c) => {
    const x = all.find((o) => o.label === c);
    return `<b>${c}</b> has ${M.spelledName(x.notes[0])} in the bass and ${x.figure ? `is figured ${x.figure}` : "needs no figure"}.`;
  });
}

// Principles of modulation: reading a move to a closely related key from its
// tell-tale new accidental, naming the closely related keys, and reading a
// pivot chord's function in the new key.
// Home keys whose dominant, subdominant and their relative minors are all
// keys in scope.
const MOD_KEYS = SCOPE[6].majorKeys.filter((home) => {
  const sc = M.scale(home, "major");
  const [sub, dom] = [sc[3], sc[4]].map((n) => M.spelledName(n, { unicode: false }));
  return [sub, dom].every((k) => SCOPE[6].majorKeys.includes(k) && SCOPE[6].minorKeys.includes(M.relativeMinorOf(k)));
});
// Related-key choices led by the dominant for the subdominant and vice versa.
function relatedKeyChoices(rng, answer, dominant, subdominant, pool) {
  const mirror = { [dominant]: subdominant, [subdominant]: dominant }[answer];
  const { choices: list, distractors } = taggedChoices(rng, answer, mirror ? [[mirror, "dominant-subdominant"]] : [], pool);
  return { choices: list, answer, meta: { type: "modulation", form: "relation", dominant, subdominant, distractors } };
}

function modulationQuestion(rng) {
  const homeKey = pick(rng, MOD_KEYS);
  const sc = M.scale(homeKey, "major");
  const domKey = M.spelledName(sc[4], { unicode: false });
  const home = keyName(homeKey);
  const dom = M.spelledName(sc[4]);
  const sub = M.spelledName(sc[3]);
  const rel = keyName(M.relativeMinorOf(homeKey));
  const shift = (n, by) => M.spelledName(M.spelled(n.letter, n.accidental + by, n.octave));
  const toDom = shift(sc[3], +1);   // raised 4th: leading note of the dominant
  const toSub = shift(sc[6], -1);   // flattened 7th: signals the subdominant
  const toRel = shift(sc[4], +1);   // raised 5th: leading note of the relative minor
  const form = rng.int(0, 2);
  if (form === 0) {
    const targets = [
      { accidental: toDom, key: `${dom} major`, rel: "the dominant" },
      { accidental: toSub, key: `${sub} major`, rel: "the subdominant" },
      { accidental: toRel, key: `${rel} minor`, rel: "the relative minor" },
    ];
    const t = pick(rng, targets);
    return withNotes({
      prompt: `A piece in <b>${home} major</b> introduces the note <b>${t.accidental}</b>, not in its key signature. To which closely related key has it most likely modulated?`,
      choices: choices(rng, t.key, [`${dom} major`, `${sub} major`, `${rel} minor`, `${home} major`]),
      answer: t.key,
      meta: { type: "modulation", form: "accidental", accidental: t.accidental, raised: t.accidental !== toSub },
      explanation: `A new <b>${t.accidental}</b> is the tell-tale of a move to <b>${t.rel}</b> (${t.key}). Modulating to the dominant raises the 4th degree (a new leading note); to the subdominant flattens the 7th; to the relative minor raises the 5th (its leading note).`,
    }, (c) => {
        const t2 = targets.find((x) => x.key === c);
        return t2 ? `A move to <b>${c}</b> would bring in ${/[♯♭]/.test(t2.accidental) ? t2.accidental : t2.accidental + "♮"}.` : `<b>${c}</b> is the home key, which has no new notes of its own.`;
      });
  }
  if (form === 1) {
    const rels = [
      { q: "dominant", key: `${dom} major` },
      { q: "subdominant", key: `${sub} major` },
      { q: "relative minor", key: `${rel} minor` },
    ];
    const r = pick(rng, rels);
    const pool = [`${dom} major`, `${sub} major`, `${rel} minor`, `${home} major`, `${keyName(M.relativeMinorOf(domKey))} minor`];
    const offer = relatedKeyChoices(rng, r.key, `${dom} major`, `${sub} major`, pool);
    return withNotes({
      prompt: `Which key is the <b>${r.q}</b> of <b>${home} major</b>?`,
      ...offer,
      meta: { ...offer.meta, revises: true },
      explanation: `The ${r.q} of ${home} major is <b>${r.key}</b>. The dominant lies a 5th above the tonic, the subdominant a 4th above, and the relative minor a minor 3rd below - three of the five most closely related keys (the other two are the relative minors of the dominant and subdominant).`,
    }, (c) => {
      const other = rels.find((x) => x.key === c);
      if (other) return `<b>${c}</b> is the ${other.q} of ${home} major.`;
      return c === `${home} major` ? `<b>${c}</b> is the home key itself.` : `<b>${c}</b> is the relative minor of ${dom} major.`;
    });
  }
  const pivots = [
    { target: `${dom} major`, func: "IV (subdominant)", rel: "the dominant" },
    { target: `${sub} major`, func: "V (dominant)", rel: "the subdominant" },
    { target: `${rel} minor`, func: "III (mediant)", rel: "the relative minor" },
  ];
  const p = pick(rng, pivots);
  const funcPool = ["IV (subdominant)", "V (dominant)", "III (mediant)", "I (tonic)", "ii (supertonic)", "vi (submediant)"];
  return withNotes({
    prompt: `A piece modulates from <b>${home} major</b> to <b>${p.target}</b> (${p.rel}), using the <b>${home} major</b> chord as the pivot. What is that chord in the new key?`,
    choices: choices(rng, p.func, funcPool),
    answer: p.func,
    explanation: `${home} major is I in ${home} major, but in ${p.target} the same chord functions as <b>${p.func}</b>. A pivot chord belongs to both keys, so the music can slip from one to the other without a jolt.`,
  }, (c) => {
    const [tonic, mode] = p.target.split(" ");
    const [root] = M.triad(tonic, mode, M.romanDegree(c));
    return `<b>${c}</b> in ${p.target} is the chord built on ${M.spelledName(root)}.`;
  });
}

const NOT_SUSPENSION_FIGURES = {
  "5-4": "A 5th above the bass is already a consonance, so it has no need to resolve.",
  "8-7": "8-7 moves from a consonance to a dissonance, the opposite of a resolution.",
  "6-5": "A 6th and a 5th above the bass are both consonances, so nothing resolves.",
};
// How many steps above the bass a 3rd, 5th, 6th and 10th lie.
const CONSONANT = [2, 4, 5, 9];
// Read from the stave, because any wording of a suspension names its figures.
function suspensionQuestion(rng) {
  const s = pick(rng, SUSPENSIONS);
  const key = pick(rng, SCOPE[7].majorKeys);
  const sig = M.keySignature(key, "major");
  const bass = M.keyScale(key, "major", 4)[pick(rng, s.bassDegrees) - 1];
  // The note that becomes the suspension is first heard as a consonance, a 3rd, 5th or
  // 6th over another bass note close by; `near` settles which.
  const near = rng.int(0, 1);
  const specOf = (fig) => {
    const pair = fig.split("-").map((n) => placeFrom([bass, M.stepInKey(bass, n - 1, sig)], TREBLE_CHORD_FLOOR));
    const [low, kept] = pair[0];
    const before = [1, 2, 3, 4, -1, -2].map((step) => M.stepInKey(low, step, sig))
      .filter((n) => M.diatonic(n) >= M.diatonic(TREBLE_CHORD_FLOOR) && CONSONANT.includes(M.diatonic(kept) - M.diatonic(n))
        && /^(perfect|major|minor)$/.test(M.interval(n, kept).quality));
    const heads = (notes, duration) => notes.map((n) => ({ ...n, duration }));
    return { clef: "treble", keySignature: sig, timeSignature: "2/4", barlines: [0],
      notes: [heads([before[near % before.length], kept], "h"), ...pair.map((notes) => heads(notes, "q"))] };
  };
  // The other suspensions first: the figures that are never one rule themselves out.
  const list = tieredChoices(rng, s.fig, [SUSPENSIONS.map((x) => x.fig), Object.keys(NOT_SUSPENSION_FIGURES)]);
  const noteOf = (fig) => NOT_SUSPENSION_FIGURES[fig] || `<b>${fig}</b> is ${SUSPENSIONS.find((x) => x.fig === fig).desc}.`;
  const rest = {
    explanation: `This is a <b>${s.fig}</b> suspension: ${s.desc}. A suspension has three stages: preparation (the note is consonant), suspension (it is kept, tied or struck again, as the harmony changes beneath it, turning dissonant) and resolution (it falls a step to a consonance). The two figures give the kept note's interval above the bass and its resolution.`,
    audio: () => audio.events(staffSound.soundOf(specOf(s.fig))),
    meta: { key, mode: "major" },
  };
  if (rng.bool()) {
    return staveChoices(rng, { prompt: `Which of these shows a <b>${s.fig}</b> suspension resolving?`, ...rest },
      [s.fig, ...list.filter((fig) => fig !== s.fig)].map((fig) => ({ spec: specOf(fig), note: `Count both intervals above the bass: this is ${fig}. ${NOT_SUSPENSION_FIGURES[fig] || ""}`.trim() })));
  }
  return withNotes({
    ...asked("In bar 2 the upper note is kept from the chord before, then resolves. Which suspension is this?", specOf(s.fig)),
    choices: list,
    answer: s.fig,
    ...rest,
  }, noteOf);
}
const SECONDARY_SEVENTHS = DIATONIC_SEVENTHS.filter((d) => d.degree !== 5);
// Major keys only: DIATONIC_SEVENTHS gives each degree's quality in major.
function secondarySeventhQuestion(rng) {
  const key = pick(rng, SCOPE[7].majorKeys);
  const form = rng.int(0, 2);
  const d = form === 1 ? pickByAnswer(rng, SECONDARY_SEVENTHS, (x) => x.quality) : pick(rng, SECONDARY_SEVENTHS);
  if (form === 0) {
    const notes = placeFrom(M.seventh(key, "major", d.degree, 0), TREBLE_CHORD_FLOOR);
    const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [notes] };
    return withNotes({
      prompt: `In <b>${keyName(key)} major</b>, name this diatonic 7th chord by Roman numeral.` + staffBlock(spec),
      a11yText: a11y(`In ${keyName(key)} major, name this root-position diatonic 7th chord by Roman numeral.`, spec),
      choices: choices(rng, d.label, DIATONIC_SEVENTHS.map((x) => x.label)),
      answer: d.label,
      explanation: `Built on degree ${d.degree} (the ${d.degName}), this is <b>${d.label}</b> - ${d.make}.`,
      audio: () => audio.chord(notes),
    }, (c) => {
      const x = DIATONIC_SEVENTHS.find((o) => o.label === c);
      return `<b>${c}</b> is built on the ${x.degName}, ${M.spelledName(M.seventh(key, "major", x.degree, 0)[0])}.`;
    });
  }
  if (form === 1) {
    return withNotes({
      prompt: `In a major key, what is the quality of the diatonic 7th chord on the <b>${d.degName}</b>?`,
      choices: choices(rng, d.quality, DIATONIC_SEVENTHS.map((x) => x.quality)),
      answer: d.quality,
      explanation: `<b>${d.label}</b> is ${d.make}, so it is a <b>${d.quality}</b> chord.`,
    }, (c) => `${cap(aOrAn(c))} <b>${c}</b> chord is ${DIATONIC_SEVENTHS.find((x) => x.quality === c).make}.`);
  }
  const inv = pick(rng, [1, 2, 3]);
  const figures = ["7", "6/5", "4/3", "4/2"];
  const invNames = ["root position", "first inversion", "second inversion", "third inversion"];
  return withNotes({
    prompt: `The diatonic 7th chord <b>${d.label}</b> appears in <b>${invNames[inv]}</b>. What is its figured bass?`,
    choices: choices(rng, figures[inv], figures),
    answer: figures[inv],
    explanation: `Any 7th chord in ${invNames[inv]} is figured <b>${figures[inv]}</b>; the figures count intervals above the bass, whatever degree the 7th is built on.`,
    meta: { revises: true },
  }, (c) => `<b>${c}</b> means ${invNames[figures.indexOf(c)]}.`);
}
const DOMINANT_7TH = [[3, "major"], [5, "perfect"], [7, "minor"]];
const about = (table, name) => table.find((x) => x.name === name);

const namesIn = (notes) => notes.map((n) => M.spelledName(n));
const strays = (a, b) => a.filter((n) => !b.includes(n));

// `notes`, a chord in `pool` that shares all but one of its notes, and each of
// those with one shared note a semitone out; null if there is no such chord.
function chordsLike(rng, notes, pool) {
  const differ = (a, b) => strays(namesIn(a), namesIn(b)).length;
  const related = pool.filter((other) => noteList(other) !== noteList(notes) && differ(other, notes) <= 1 && differ(notes, other) <= 1);
  if (!related.length) return null;
  const other = pick(rng, related);
  const shared = pick(rng, notes.slice(1).filter((n) => namesIn(other).includes(M.spelledName(n))));
  const wrong = misspelt(rng, shared, notes);
  const bent = (list) => list.map((n) => (M.spelledName(n) === M.spelledName(shared) ? wrong : n));
  return crossed(rng, (swap, bend) => { const list = swap ? other : notes; return bend ? bent(list) : list; });
}

// The root position dominant 7th `notes` and the triad it resolves to, `goal`, in four
// parts: the 3rd rises to the root, the 5th falls to it and the 7th falls to the 3rd.
function resolveDominant(notes, goal) {
  const [root, third, , seventh] = notes;
  const at = (n, d) => ({ ...n, octave: M.fromDiatonic(d).octave });
  const arrival = at(goal[0], M.diatonic(third) + 1);
  return {
    upper: [notes.slice(1), [arrival, at(goal[1], M.diatonic(seventh) - 1)]],
    lower: [[{ ...root, octave: root.octave - 1 }], [{ ...arrival, octave: arrival.octave - 2 }]],
  };
}
const soundResolution = ({ upper, lower }) => audio.events(resolving(...upper.map((notes, i) => [...lower[i], ...notes])));

// A chord drawn in a key, asked both ways: name it, or pick its spelling.
// Each chord is { name, called, notes, nearMisses? }; `nearMisses` are likely
// misspellings of it.
// `nameOnly` keeps a chord out of the spelling form, and `known` marks one from a
// lower grade, whose spelling is revision.
/** @param {*} rng
 * @param {{ k: string, sig: any, chords: any[], c: any, ask: string, why: string, shown?: object, play: () => void }} spec */
function chordInKeyQuestion(rng, { k, sig, chords, c, ask, why, shown, play }) {
  const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
  const spec = { clef: "treble", keySignature: sig, notes: [notes] };
  const explanation = why + staffBlock(shown || spec);
  if (c.nameOnly || rng.bool(0.6)) {
    return withNotes({
      prompt: `In <b>${k}</b>, ${ask}` + staffBlock(spec),
      a11yText: a11y(`In ${k}, ${ask}`, spec),
      choices: choices(rng, c.name, chords.map((x) => x.name)),
      answer: c.name,
      explanation,
      audio: play,
    }, (c) => `${/^V7/.test(c) ? "" : "The "}<b>${c}</b> here would be ${noteList(about(chords, c).notes)}.`);
  }
  const answer = noteList(c.notes);
  const pool = [...chords.map((x) => x.notes), ...(c.nearMisses || [])];
  const near = chordsLike(rng, c.notes, pool);
  return withNotes({
    prompt: `In <b>${k}</b>, which notes form <b>${c.called}</b>?`,
    choices: near ? rng.shuffle(near.map(noteList)) : choices(rng, answer, pool.map(noteList)),
    answer,
    explanation,
    audio: play,
    ...(c.known && { meta: { revises: true } }),
  }, (list) => {
    const other = chords.find((x) => noteList(x.notes) === list);
    if (other) return `Those notes form ${other.called || `a ${other.name}`}.`;
    const extra = strays(list.split("-"), answer.split("-"));
    return extra.length ? `${M.andList(extra)} ${extra.length > 1 ? "do" : "does"} not belong in this chord.`
      : "Those are the right notes, but the chord is in the wrong position.";
  });
}

// The Grade 7 chords of a key.
function chromaticChordsIn(key, mode) {
  const tonic = M.parseSpelled(key, 4);
  const lead = M.transpose(tonic, 7, "major");
  const flat2 = M.transpose(tonic, 2, "minor");
  const n6bass = M.transpose(flat2, 3, "major");
  const [dom, sup] = [M.seventh(key, mode, 5), M.seventh(key, mode, 2)];
  const name = M.spelledName;
  const chord = (title, label, notes, how, extra) =>
    Object.assign({ name: title, called: `the ${title} (${label})`, label, notes, how, why: about(CHROMATIC_CHORDS, title).why }, extra);
  return [
    chord("diminished 7th", "vii°7", stack(lead, [[3, "minor"], [5, "diminished"], [7, "diminished"]]),
      `four notes stacked in minor 3rds on the leading note, ${name(lead)}`),
    chord("Neapolitan 6th", "♭IIb", stack(n6bass, [[3, "minor"], [6, "minor"]]),
      `a major triad on the flattened supertonic, ${name(flat2)}, in first inversion with its 3rd, ${name(n6bass)}, in the bass`,
      { nearMisses: [M.chordTriad(flat2, "major"), stack(n6bass, [[3, mode === "major" ? "major" : "minor"], [6, "major"]])] }),
    chord("dominant 7th", "V7", dom, `a major triad on the dominant, ${name(dom[0])}, with a minor 7th added`, { known: true }),
    chord("supertonic 7th", mode === "minor" ? "iiø7" : "ii7", sup,
      `the diatonic 7th chord on the supertonic, ${name(sup[0])}${mode === "minor" ? " (half-diminished in a minor key)" : ""}`, { known: true }),
  ];
}

function chromaticChordQuestion(rng) {
  const { key, mode, label: k } = pickScopeKey(rng, 7);
  const chords = chromaticChordsIn(key, mode);
  const c = pick(rng, chords);
  const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
  return chordInKeyQuestion(rng, {
    k, sig: M.keySignature(key, mode), chords, c, ask: "which chord is this?",
    why: `${noteList(c.notes)} is <b>${c.called}</b> of ${k}: ${c.how}. ${cap(c.why)}.`,
    play: () => audio.chord(notes),
  });
}
// All three share the augmented 6th interval, which is why they resolve alike.
const AUG6_RESOLVE = "All three are spelled around an <b>augmented 6th</b> (e.g. A♭ below, F♯ above): that interval strains to expand <i>outward</i> by a semitone in each direction onto the octave of the dominant, which is what gives every augmented 6th chord its strong pull to V.";
// The three augmented 6ths of a key on the flattened submediant, plus the
// dominant 7th that sounds like the German 6th but is spelled with a minor 7th.
function augmentedSixthsIn(key) {
  const bass = M.transpose(M.parseSpelled(key, 4), 6, "minor");
  const sixth = (title, intervals, extra) =>
    Object.assign({ called: `the ${title}`, notes: stack(bass, intervals) }, about(AUG_SIXTHS, title), extra);
  return [
    sixth("Italian 6th", [[3, "major"], [6, "augmented"]],
      { nearMisses: [stack(bass, [[3, "major"], [7, "minor"]]), stack(bass, [[3, "minor"], [6, "augmented"]])] }),
    sixth("French 6th", [[3, "major"], [4, "augmented"], [6, "augmented"]]),
    sixth("German 6th", [[3, "major"], [5, "perfect"], [6, "augmented"]]),
    { name: "dominant 7th", notes: stack(bass, DOMINANT_7TH), nameOnly: true },
  ];
}

function augmentedSixthQuestion(rng) {
  const { key, mode, label } = pickScopeKey(rng, 8);
  const chords = augmentedSixthsIn(key);
  const c = pick(rng, chords);
  const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
  const bass = M.spelledName(notes[0]);
  let why, play;
  if (c.nameOnly) {
    const goal = M.transpose(notes[0], 4, "perfect");
    why = `${noteList(notes)} is a <b>dominant 7th</b>. Its top note, ${M.spelledName(notes[3])}, is a <b>minor 7th</b> above ${bass}, not an augmented 6th: it sounds exactly like a German 6th but is spelled as the dominant 7th of ${bass}, so it resolves to a chord on ${M.spelledName(goal)}, not to V.`;
    play = () => soundResolution(resolveDominant(notes, M.chordTriad(goal, "major")));
  } else {
    // From a German 6th, straight to V would make consecutive 5ths.
    const german = c.name === "German 6th";
    const next = stack(M.transpose(notes[0], 2, "minor", -1), german ? [[4, "perfect"], [6, mode], [8, "perfect"]] : [[3, "major"], [5, "perfect"], [8, "perfect"]]);
    why = `${noteList(notes)} is the <b>${c.name}</b>. Above the flattened submediant, ${bass}, it has ${c.desc}: ${c.why}. ${AUG6_RESOLVE}${german ? " Here it moves to a 6/4 chord over the dominant first, which avoids those 5ths." : ""}`;
    play = () => audio.events(resolving(notes, next));
  }
  return chordInKeyQuestion(rng, {
    k: label, sig: M.keySignature(key, mode), chords, c, ask: "which chord is this?", why, play,
  });
}

// Secondary dominant 7ths of a major key: V7 of each chord from ii to vi.
const SECONDARY_TARGETS = [{ degree: 2, label: "ii" }, { degree: 3, label: "iii" }, { degree: 4, label: "IV" }, { degree: 5, label: "V" }, { degree: 6, label: "vi" }];
function secondaryDominantsIn(key) {
  const scale = M.scale(key, "major");
  return SECONDARY_TARGETS.map((t) => {
    const target = scale[t.degree - 1];
    const name = `V7/${t.label}`;
    return { name, called: name, target, targetLabel: t.label, degree: t.degree, notes: stack(M.transpose(target, 5, "perfect"), DOMINANT_7TH) };
  });
}

function secondaryDominantQuestion(rng) {
  const key = pick(rng, SCOPE[8].majorKeys);
  const chords = secondaryDominantsIn(key);
  const c = pick(rng, chords);
  const k = `${keyName(key)} major`;
  const sig = M.keySignature(key, "major");
  const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
  const resolution = resolveDominant(notes, M.triad(key, "major", c.degree));
  const outside = c.notes.filter((n) => n.accidental !== M.keyAccidental(sig, n.letter));
  const chromatic = outside.length ? ` Its ${outside.map((n) => M.spelledName(n)).join(" and ")} ${outside.length > 1 ? "are" : "is"} not in ${k}.` : "";
  const target = M.spelledName(c.target);
  return chordInKeyQuestion(rng, {
    k, sig, chords, c, ask: "this is a secondary dominant 7th. Label it.",
    why: `${noteList(c.notes)} is the dominant 7th of ${target}, so it is <b>${c.name}</b>: its root, ${M.spelledName(c.notes[0])}, is a perfect 5th above ${target}, and it resolves to chord ${c.targetLabel}.${chromatic}`,
    shown: { brace: true, staves: [{ clef: "treble", keySignature: sig, notes: resolution.upper }, { clef: "bass", keySignature: sig, notes: resolution.lower }] },
    play: () => soundResolution(resolution),
  });
}

const api = { majorNumeral, G5_CADENCE_PAIRS, positionWhy, withOtherThird, triadFunctionQuestion, tonicTriadQuestion, chordIdQuestion, g5CadenceQuestion,
  beyondGrade5, interruptedCadenceQuestion, cadenceHarmonyQuestion, figuredBassQuestion,
  dominant7thQuestion, supertonic7thQuestion, dominant7thNotationQuestion,
  figuredBassInKeyQuestion, modulationQuestion, suspensionQuestion,
  secondarySeventhQuestion, chromaticChordQuestion, augmentedSixthQuestion,
  secondaryDominantQuestion };

export default api;
