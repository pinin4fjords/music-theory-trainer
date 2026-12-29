// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/generators/cadences.js - question generators for the cadences of Grade 6:
 * all four in every key, and the cadential 6/4.
 *
 * Each takes the seeded rng and returns a fresh Question (see core/validate.js).
 */
import M from "../../music.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import gradeScope from "../grade-scope.js";
import chordsData from "../data/chords.js";
import chordsInKey from "../chords-in-key.js";
import fourParts from "../four-parts.js";

const { pick, pickByAnswer, resolving, asked, aOrAn, cap, noteList, withNotes } = helpers;
const { pickScopeKey, gradeKeys, keyLabel } = gradeScope;
const { figureFor, figureText, figuredBass } = chordsInKey;
const { chordOf, setOnStaves } = fourParts;
const SCOPE = curriculum.WRITTEN_SCOPE[6];
const CADENCES = chordsData.CADENCES.filter((c) => SCOPE.cadences.includes(c.name));

const CLOSES = {
  perfect: "the dominant goes to the tonic, which sounds finished",
  plagal: "the subdominant goes to the tonic, a gentler close with no leading note",
  imperfect: "the music stops on the dominant, which sounds unfinished",
  interrupted: "the dominant goes to the submediant, where the tonic was expected",
};
// Chords, as degrees, that lead well to the first chord of a cadence.
const LEADS_TO = { 1: [4, 5], 2: [1, 6], 4: [1, 6], 5: [1, 2, 4] };
// The supertonic is in first inversion, as its triad is diminished in a minor key.
const inPosition = (key, mode, degree, seventh) => chordOf(key, mode, degree, degree === 2 ? 1 : 0, seventh);
const DOMINANT_SEVENTH_SHARE = 0.4;

const numerals = (chords) => chords.map((c) => c.roman).join(" - ");

// Three chords in four parts: two minims, then a semibreve in the next bar.
const threeChords = (rng, key, mode, chords) => setOnStaves(rng, { key, mode }, chords, ["h", "h", "w"], { barlines: [1], endBar: "final" });

function cadenceInKeyQuestion(rng) {
  const { key, mode, label } = pickScopeKey(rng, 6);
  const c = pick(rng, CADENCES);
  const [first, last] = [c.approaches ? pick(rng, c.approaches) : c.prog[0], c.prog[1]];
  const chords = [inPosition(key, mode, pick(rng, LEADS_TO[first])),
    inPosition(key, mode, first, first === 5 && rng.bool(DOMINANT_SEVENTH_SHARE)), inPosition(key, mode, last)];
  const spec = threeChords(rng, key, mode, chords);
  const close = chords.slice(1);
  return withNotes({
    ...asked(`In <b>${label}</b>, which cadence do the last two chords make?`, spec),
    choices: rng.shuffle(CADENCES.map((x) => x.name)),
    answer: c.name,
    meta: { type: "cadence", key, mode, practised: { cadence: c.name } },
    explanation: `The last two chords are ${noteList(close[0].notes)} and ${noteList(close[1].notes)}: <b>${numerals(close)}</b>. That is ${aOrAn(c.name)} <b>${c.name} cadence</b>: ${CLOSES[c.name]}.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
  }, (name) => `In ${aOrAn(name)} <b>${name}</b> cadence, ${CLOSES[name]}.`);
}

// What may stand before V, as degree and inversion, and where V then goes.
const BEFORE_V = [[4, 0], [2, 1]];
const TONIC_64 = [1, 2];

// The 6/4 read from the notes: the bass and the last chord both have to be checked, as
// chord IV or iib may stand there instead and V may go to vi.
function cadentialChordsQuestion(rng) {
  const { key, mode, label } = pickScopeKey(rng, 6);
  const seventh = rng.bool(DOMINANT_SEVENTH_SHARE);
  const other = pick(rng, BEFORE_V);
  const lines = [TONIC_64, other].flatMap((before) => [1, 6].map((goal) =>
    [chordOf(key, mode, ...before), chordOf(key, mode, 5, 0, seventh), chordOf(key, mode, goal)]));
  const chords = pick(rng, lines);
  const spec = threeChords(rng, key, mode, chords);
  const is64 = chords[0].roman === lines[0][0].roman;
  return withNotes({
    ...asked(`In <b>${label}</b>, which three chords close this phrase?`, spec),
    choices: rng.shuffle(lines.map(numerals)),
    answer: numerals(chords),
    explanation: `From the bass up, the chords are ${chords.map((c) => noteList(c.notes)).join(", then ")}: <b>${numerals(chords)}</b>. `
      + (is64 ? `The bass stays on the dominant, ${M.spelledName(chords[0].notes[0])}, while the 6th and 4th above it fall to a 5th and 3rd. That is the <b>cadential 6/4</b>.`
        : `The bass moves from ${M.spelledName(chords[0].notes[0])} to the dominant, so there is no 6/4 here.`),
    audio: () => audio.events(staffSound.soundOf(spec)),
    meta: { key, mode },
  }, (c) => {
    const line = lines.find((x) => numerals(x) === c);
    const i = line.findIndex((x, at) => x.roman !== chords[at].roman);
    return `In <b>${c}</b>, the ${["first", "second", "last"][i]} chord is ${noteList(line[i].notes)}, with ${M.spelledName(line[i].notes[0])} in the bass.`;
  });
}

const PROGRESSION_ENDS = ["5/3", "5/♯", "5/♮"];
// The figure under V after a 6/4: a minor key's leading note needs its sign.
function cadentialFiguresQuestion(rng) {
  const endOf = ({ key, mode }) => `5/${figureText(figureFor(M.triad(key, mode, 5), 0, M.keySignature(key, mode))) || "3"}`;
  const keys = gradeKeys(6).map((k) => ({ ...k, end: endOf(k) })).filter((k) => PROGRESSION_ENDS.includes(k.end));
  const { key, mode, end } = pickByAnswer(rng, keys, (k) => k.end);
  const label = keyLabel({ key, mode });
  const tonic = M.triad(key, mode, 1, 2);
  const dominant = M.triad(key, mode, 5);
  const bass = figuredBass(key, mode, tonic, 2);
  const held = bass.notes[0];
  const spec = { ...bass, notes: [{ ...held, duration: "h" }, { ...held, duration: "h" }], figures: [bass.figures[0], ["?"]] };
  const leading = M.spelledName(dominant[1]);
  const signOfLeading = dominant[1].accidental === 1 ? "♯" : dominant[1].accidental === 0 ? "♮" : "";
  return withNotes({
    ...asked(`In <b>${label}</b>, this bass carries the cadential 6/4: chord ${chordOf(key, mode, 1, 2).roman}, then ${chordOf(key, mode, 5).roman}. Which figure, with only the signs it needs, belongs at the question mark?`, spec),
    choices: rng.shuffle(PROGRESSION_ENDS),
    answer: end,
    explanation: `Over ${M.spelledName(held)}, the 6th falls to a 5th and the 4th to a 3rd, giving ${noteList(dominant)}. ${mode === "major" ? `The key signature gives ${leading}, the 3rd, so it needs no sign.`
      : `The 3rd is ${leading}, the leading note, which the key signature does not give, so the figure needs its sign.`} The figures are <b>6/4 - ${end}</b>.`,
    audio: () => audio.events(resolving(tonic, dominant)),
    meta: { key, mode },
  }, (c) => `${cap(aOrAn(c))} <b>${c}</b> ${c === "5/3" ? "leaves the 3rd as the key signature has it" : `puts a ${c.at(-1) === "♯" ? "sharp" : "natural"} on the 3rd`}. `
    + (c.at(-1) === signOfLeading ? "The key signature already gives that note, so the sign isn't needed." : "The 3rd of V is the leading note."));
}

const cadentialSixFourQuestion = (rng) => (rng.bool(0.65) ? cadentialChordsQuestion(rng) : cadentialFiguresQuestion(rng));

const api = { cadenceInKeyQuestion, cadentialSixFourQuestion };

export default api;
