/* content/score-reading.js - what can be read from a printed score.
 *
 * A score extract (content/data/scores.js) writes each stave's music as text, bars
 * divided by "|" and events by spaces: notes joined by "+", a slash, the note value.
 * read() turns one into parts with their written and sounding notes. The facts below
 * come from the notes alone, and each is null where they leave more than one answer.
 *
 * Default export: the module's API object.
 *   read(extract) -> { parts, bars, barTicks, metre, ... }: each part has its
 *        `instrument`, `clef`, `sig` and `line` of events { at, ticks, bar, notes,
 *        sounding, ... }
 *   soundingAt(score, from, to) -> [{ part, event, note }] heard in a stretch of time
 *   chordAt(score, from, to) -> { root, quality, seventh, inversion, notes } or null
 *   isDiatonic(score, from, to) -> whether bars `from` up to `to` keep to one key's notes
 *   keyAround(score, bar) -> the { key, mode } bars `bar` and the next are clearly in, or null
 *   numeral(chord, key) -> "Vb", "V7c" and so on, or null outside the key
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import chordsInKey from "./chords-in-key.js";
import instrumentsData from "./data/score-instruments.js";

const { instrumentsOf } = instrumentsData;
const { FORMS } = chordsInKey;
const ARTICULATION = { "'": "staccato", "!": "staccatissimo", _: "tenuto", "^": "accent", "\"": "marcato", "@": "fermata" };
const ORNAMENT = { tr: "trill", tu: "turn", um: "upperMordent", lm: "lowerMordent" };
const TOKEN = /^(?:([A-G][#b]*\d)&)?(R|r|[A-G][^/]*)(?:\/(breve|w|h|q|8|16|32)(\.*))?(.*)$/;

const pitch = (text) => {
  const [, letter, signs, octave] = /^([A-G])([#b]*)(\d)$/.exec(text);
  return M.spelled(letter, signs.startsWith("#") ? signs.length : -signs.length, Number(octave));
};

function event(token, barTicks) {
  const [, grace, what, duration, dots, rest] = TOKEN.exec(token);
  const whole = what === "R";
  const written = whole ? barTicks : RM.valueTicks(duration, dots.length);
  const signs = rest.replace(/\{.*?\}|%../g, "");
  const dynamic = /\{(.*?)\}/.exec(rest);
  const ornament = /%(..)/.exec(rest);
  const articulation = [...signs].find((c) => ARTICULATION[c]);
  return {
    whole, rest: /^[Rr]/.test(what),
    notes: /^[A-G]/.test(what) ? what.split("+").map(pitch) : [],
    duration: whole ? "w" : duration, dots: whole ? 0 : dots.length,
    ticks: written,
    tie: signs.includes("~"), slurs: [...signs].filter((c) => c === "(" || c === ")"),
    pins: [...signs].filter((c) => "<>|".includes(c)),
    ...(grace ? { grace: pitch(grace) } : {}),
    ...(dynamic ? { dynamic: dynamic[1] } : {}),
    ...(ornament ? { ornament: ORNAMENT[ornament[1]] } : {}),
    ...(articulation ? { articulation: ARTICULATION[articulation] } : {}),
  };
}

function sounds({ interval }, note) {
  if (!interval) return note;
  const [number, quality, dir] = interval;
  return M.transpose(note, number, quality, dir);
}

const read = (function () {
  const known = new Map();
  return (extract) => {
    if (!known.has(extract)) known.set(extract, readOnce(extract));
    return known.get(extract);
  };
}());

function readOnce(extract) {
  const barTicks = RM.metre(extract.metre).bar;
  const instruments = instrumentsOf(extract.staves.map(({ name }) => name));
  const parts = extract.staves.map(({ clef, key, music }, i) => ({
    clef, instrument: instruments[i], sig: key,
    line: music.split(" | ").flatMap((bar, b) => {
      let at = b * barTicks;
      return bar.split(" ").map((token) => {
        const written = event(token, barTicks);
        const e = { ...written, at, bar: b, sounding: written.notes.map((n) => sounds(instruments[i], n)) };
        at += e.ticks;
        return e;
      });
    }),
  }));
  return { ...extract, parts, barTicks, bars: extract.staves[0].music.split(" | ").length };
}

function soundingAt(score, from, to) {
  return score.parts.flatMap((part) => part.line.filter((e) => e.at < to && e.at + e.ticks > from)
    .flatMap((event) => event.sounding.map((note) => ({ part, event, note }))));
}

const QUALITIES = { major: [4, 7], minor: [3, 7], diminished: [3, 6], augmented: [4, 8] };
const semis = (root, n) => (M.spelledToMidi(n) - M.spelledToMidi(root) + 120) % 12;

function chordAt(score, from, to) {
  const heard = soundingAt(score, from, to);
  const names = [...new Map(heard.map(({ note }) => [M.spelledName(note), note])).values()];
  if (names.length < 3 || names.length > 4) return null;
  const lowest = heard.filter(({ event }) => event.at <= from && event.at + event.ticks >= to)
    .sort((a, b) => M.spelledToMidi(a.note) - M.spelledToMidi(b.note))[0];
  const least = Math.min(...heard.map(({ note }) => M.spelledToMidi(note)));
  if (!lowest || M.spelledToMidi(lowest.note) !== least) return null;
  for (const root of names) {
    const steps = (n) => (M.diatonic(M.spelled(n.letter, 0, 4)) - M.diatonic(M.spelled(root.letter, 0, 4)) + 7) % 7;
    const at = (step) => names.find((n) => steps(n) === step);
    const [third, fifth, seventh] = [at(2), at(4), at(6)];
    if (!third || !fifth || names.length !== (seventh ? 4 : 3)) continue;
    const quality = Object.keys(QUALITIES).find((q) => QUALITIES[q][0] === semis(root, third) && QUALITIES[q][1] === semis(root, fifth));
    if (!quality) return null;
    const notes = [root, third, fifth, ...(seventh ? [seventh] : [])];
    return { root, quality, seventh: seventh ? semis(root, seventh) : null, inversion: notes.findIndex((n) => M.sameName(n, lowest.note)), notes };
  }
  return null;
}

// One name for each key, so that none is ruled out by another that sounds the same.
const KEYS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"].map((key) => ({ key, mode: "major" }))
  .concat(["A", "E", "B", "F#", "C#", "G#", "D#", "D", "G", "C", "F", "Bb"].map((key) => ({ key, mode: "minor" })));
const scales = new Map(KEYS.map((k) => [k, new Set(FORMS[k.mode]
  .flatMap((form) => M.scale(k.key, form).map((n) => M.spelledName(n))))]));

/** Whether every note heard from bar `from` up to bar `to` belongs to one major or minor key, however it is spelled. */
const pitchClasses = new Map(KEYS.map((k) => [k, new Set(FORMS[k.mode].flatMap((form) => M.scale(k.key, form).map((n) => M.pitchClass(M.spelledName(n)))))]));
function isDiatonic(score, from, to) {
  const heard = soundingAt(score, from * score.barTicks, to * score.barTicks).map(({ note }) => M.pitchClass(M.spelledName(note)));
  return [...pitchClasses.values()].some((scale) => heard.every((n) => scale.has(n)));
}

const isTonic = (roman) => /^[Ii](?![iIvV])/.test(roman);
const isDominant = (roman) => /^(V(?!I)|vii)/.test(roman);

// The only key whose scale holds every note of the two bars and of the bar on each side,
// where the two have its 4th, its leading note and its dominant chord moving to its tonic.
// Without the bars around them, a chord that only decorates another key looks like a key of its own.
function keyAround(score, bar) {
  const [from, to] = [bar, Math.min(bar + 2, score.bars)].map((b) => b * score.barTicks);
  const namesIn = (a, b) => new Set(soundingAt(score, a, b).map(({ note }) => M.spelledName(note)));
  const names = namesIn(from, to);
  const around = [...namesIn(from - score.barTicks, to + score.barTicks)];
  const { beat } = RM.metre(score.metre);
  const chords = [];
  for (let at = from; at < to; at += beat) chords.push(chordAt(score, at, at + beat));
  const fits = KEYS.filter((k) => {
    const scale = M.scale(k.key, k.mode === "major" ? "major" : "harmonicMinor");
    if (!around.every((n) => scales.get(k).has(n)) || ![3, 6].every((i) => names.has(M.spelledName(scale[i])))) return false;
    const romans = chords.map((c) => (c && numeral(c, k)) || "").filter((r, i, all) => r !== all[i - 1]);
    // A minor key's natural 7th degree carries the dominant of its relative major.
    return !romans.some((r) => /^VII/.test(r)) && romans.some((r, i) => isDominant(r) && isTonic(romans[i + 1] || ""));
  });
  return fits.length === 1 ? fits[0] : null;
}

function numeral(chord, { key, mode }) {
  for (const form of FORMS[mode]) {
    const scale = M.scale(key, form);
    const degree = scale.findIndex((n) => M.sameName(n, chord.root)) + 1;
    if (!degree) continue;
    const size = chord.seventh == null ? 3 : 4;
    const notes = M.stackThirds(scale, degree, size);
    if (!notes.every((n, i) => M.sameName(n, chord.notes[i]))) continue;
    return M.numeralOf(degree, chord.quality) + (size === 4 ? "7" : "") + M.POSITION_LETTER[chord.inversion];
  }
  return null;
}

const api = { read, soundingAt, chordAt, isDiatonic, keyAround, numeral };

export default api;
