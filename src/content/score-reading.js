/* content/score-reading.js - what can be read from a printed score.
 *
 * A score extract (content/data/scores.js) writes each stave's voices as text, bars
 * divided by "|" and events by spaces: notes joined by "+", a slash, the note value.
 * read() turns one into parts with their written and sounding notes. The facts below
 * come from the notes alone, and each is null where they leave more than one answer.
 *
 * Default export: the module's API object.
 *   read(extract) -> { parts, bars, barTicks, metre, ... }: each part has its
 *        `instrument`, `clef`, `sig` and `voices` of events { at, ticks, bar, notes,
 *        sounding, ... }
 *   sounds(instrument, note) -> the note an instrument's written note sounds as
 *   soundingAt(score, from, to) -> [{ part, event, note }] heard in a stretch of time
 *   chordAt(score, from, to) -> { root, quality, seventh, inversion, notes } or null
 *   keyAround(score, bar) -> the { key, mode } bars `bar` and the next settle in, or null
 *   numeral(chord, key) -> "Vb", "V7c" and so on, or null outside the key
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import instrumentsData from "./data/score-instruments.js";

const { partNamed } = instrumentsData;
const ARTICULATION = { "'": "staccato", "!": "staccatissimo", _: "tenuto", "^": "accent", "\"": "marcato", "@": "fermata" };
const ORNAMENT = { tr: "trill", tu: "turn", um: "upperMordent", lm: "lowerMordent" };
const TOKEN = /^(?:([A-G][#b]*\d)&)?(R|Z|r|z|[A-G][^/]*)(?:\/(breve|w|h|q|8|16|32)(\.*))?(.*)$/;

const pitch = (text) => {
  const [, letter, signs, octave] = /^([A-G])([#b]*)(\d)$/.exec(text);
  return M.spelled(letter, signs.startsWith("#") ? signs.length : -signs.length, Number(octave));
};

function event(token, barTicks) {
  const [, grace, what, duration, dots, rest] = TOKEN.exec(token);
  const whole = what === "R" || what === "Z";
  const written = whole ? barTicks : RM.valueTicks(duration, dots.length);
  const signs = rest.replace(/\{.*?\}|%../g, "");
  const dynamic = /\{(.*?)\}/.exec(rest);
  const ornament = /%(..)/.exec(rest);
  const articulation = [...signs].find((c) => ARTICULATION[c]);
  return {
    whole, blank: what === "Z" || what === "z", rest: /^[RZrz]/.test(what),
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
  const parts = extract.staves.map(({ name, clef, key, voices }, index) => {
    const instrument = partNamed(name);
    return {
      index, name, clef, instrument, sig: key,
      voices: voices.map((line) => line.split(" | ").flatMap((bar, b) => {
        let at = b * barTicks;
        return bar.split(" ").map((token) => {
          const written = event(token, barTicks);
          const e = { ...written, at, bar: b, sounding: written.notes.map((n) => sounds(instrument, n)) };
          at += e.ticks;
          return e;
        });
      })),
    };
  });
  return { ...extract, parts, barTicks, bars: extract.staves[0].voices[0].split(" | ").length };
}

function soundingAt(score, from, to) {
  return score.parts.flatMap((part) => part.voices.flatMap((events) => events
    .filter((e) => e.at < to && e.at + e.ticks > from)
    .flatMap((event) => event.sounding.map((note) => ({ part, event, note })))));
}

const QUALITIES = { major: [4, 7], minor: [3, 7], diminished: [3, 6], augmented: [4, 8] };
const semis = (root, n) => ((M.pitchClass(M.spelledName(n)) - M.pitchClass(M.spelledName(root))) + 12) % 12;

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

const KEYS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"].map((key) => ({ key, mode: "major" }))
  .concat(["A", "E", "B", "F#", "C#", "G#", "D#", "D", "G", "C", "F", "Bb"].map((key) => ({ key, mode: "minor" })));
const scales = new Map(KEYS.map((k) => [k, new Set((k.mode === "major" ? ["major"] : ["harmonicMinor", "melodicMinorAsc", "naturalMinor"])
  .flatMap((form) => M.scale(k.key, form).map((n) => M.spelledName(n))))]));

// The only key whose scale holds every note of the two bars, where they have its 4th, its
// leading note and its whole tonic chord on some beat. The 4th and the leading note
// together belong to one major key, and a minor key's leading note is a raised one.
function keyAround(score, bar) {
  const from = bar * score.barTicks;
  const to = Math.min(bar + 2, score.bars) * score.barTicks;
  const names = new Set(soundingAt(score, from, to).map(({ note }) => M.spelledName(note)));
  const beat = RM.metre(score.metre).beat;
  const chords = [];
  for (let at = from; at < to; at += beat) chords.push(chordAt(score, at, at + beat));
  const fits = KEYS.filter((k) => {
    const scale = M.scale(k.key, k.mode === "major" ? "major" : "harmonicMinor");
    return [...names].every((n) => scales.get(k).has(n)) && [3, 6].every((i) => names.has(M.spelledName(scale[i])))
      && chords.some((c) => c && /^[Ii](?![iIvV])/.test(numeral(c, k) || ""));
  });
  return fits.length === 1 ? fits[0] : null;
}

const POSITION = ["", "b", "c", "d"];
function numeral(chord, { key, mode }) {
  const forms = mode === "major" ? ["major"] : ["harmonicMinor", "melodicMinorAsc", "naturalMinor"];
  for (const form of forms) {
    const scale = M.scale(key, form);
    const degree = scale.findIndex((n) => M.sameName(n, chord.root)) + 1;
    if (!degree) continue;
    const size = chord.seventh == null ? 3 : 4;
    const notes = M.stackThirds(scale, degree, size);
    if (!notes.every((n, i) => M.sameName(n, chord.notes[i]))) continue;
    return M.numeralOf(degree, chord.quality) + (size === 4 ? "7" : "") + POSITION[chord.inversion];
  }
  return null;
}

const api = { read, sounds, soundingAt, chordAt, keyAround, numeral };

export default api;
