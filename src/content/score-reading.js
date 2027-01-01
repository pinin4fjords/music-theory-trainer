// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/score-reading.js - what can be read from a printed score.
 *
 * A score passage (content/data/scores.js) and an aural excerpt (content/aural/excerpts.js)
 * write each stave's music as text: bars divided by " | ", the voices in a bar by " ; "
 * with the upper first, and events by spaces. An event is:
 *   C4+E4/q.   notes, a slash, the value and its dots; r/q a rest; R a bar's rest
 *   =C4  C4~   a note tied from before the passage, and one of a chord tied to the next
 *   /8:3       a tuplet value, 3 in the time of the usual 2; /8:3/4 gives the other number
 *   D5,E5&     grace notes before the event's own
 *   ~ ( )      after the value: all its notes tied to the next, a slur's start and end
 *   '!_^"@     articulation, as in ARTICULATION
 *   %tr %ar    an ornament, as in ORNAMENT, or an arpeggio; %t2 strokes through the stem,
 *              and %T2 between this event and the next, which take turns
 *   {p} < > |  a dynamic, the start of either hairpin, and the end of one
 *   s1/8       nothing printed for that part of a semibreve
 *   clef:bass  a change of clef
 *
 * read() turns one into parts with their written and sounding notes. The facts below
 * come from the notes alone, and each is null where they leave more than one answer.
 *
 * Default export: the module's API object.
 *   read(extract) -> { parts, bars, barTicks, metre, ... }: each part has its
 *        `instrument`, `clef`, `sig` and `voices`, lists of events { at, ticks, bar, notes,
 *        sounding, ... }, of which `line` is the first
 *   heard(score) -> the notes heard, { at, ticks, midi, part, sound } with `part` an index and
 *        `sound` as staff-sound.js soundingPart() gives it: a tie
 *        makes one note, and one tied from before the passage is left out
 *   slurs(events) -> a voice's slurs as [first, last], null at an end that is outside the passage
 *   hairpins(events) -> its hairpins as [first, last, "cresc" or "dim"], `last` null where one goes
 *        on past the passage. The next dynamic ends one that has no end of its own
 *   soundingAt(score, from, to) -> [{ part, event, note }] heard in a stretch of time
 *   chordAt(score, from, to) -> { root, quality, seventh, inversion, notes } or null
 *   isDiatonic(score, from, to) -> whether bars `from` up to `to` keep to one key's notes
 *   keyAround(score, bar) -> the { key, mode } bars `bar` and the next are clearly in, or null
 *   numeral(chord, key) -> "Vb", "V7c" and so on, or null outside the key
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import staffSound from "../staff-sound.js";
import chordsInKey from "./chords-in-key.js";
import instrumentsData from "./data/score-instruments.js";

const { instrumentsOf } = instrumentsData;
const { FORMS } = chordsInKey;
const ARTICULATION = { "'": "staccato", "!": "staccatissimo", _: "tenuto", "^": "accent", "\"": "marcato", "@": "fermata" };
const ORNAMENT = { tr: "trill", tu: "turn", um: "upperMordent", lm: "lowerMordent" };
const TOKEN = /^(?:([^&/]+)&)?(R|r|[=A-G][^/]*)(?:\/(breve|w|h|q|8|16|32|64)(\.*)(?::(\d+)(?:\/(\d+))?)?)?(.*)$/;
const USUAL = { 3: 2, 5: 4, 7: 4, 9: 8 }; // how many a tuplet takes the time of
const SEMIBREVE = RM.valueTicks("w", 0);

const pitch = (text) => {
  const [, letter, signs, octave] = /^=?([A-G])([#b]*)(\d)~?$/.exec(text);
  return M.spelled(letter, signs.startsWith("#") ? signs.length : -signs.length, Number(octave));
};

function event(token, barTicks) {
  const [, graces, what, duration, dots, inTuplet, timeOf, rest] = TOKEN.exec(token);
  const whole = what === "R";
  const names = /^[=A-G]/.test(what) ? what.split("+") : [];
  const signs = rest.replace(/\{.*?\}|%../g, "");
  const dynamic = /\{(.*?)\}/.exec(rest);
  const codes = [...rest.matchAll(/%(..)/g)].map(([, code]) => code);
  const ornament = codes.find((code) => ORNAMENT[code]);
  const strokes = codes.find((code) => /^t\d/.test(code));
  const pair = codes.find((code) => /^T\d/.test(code));
  const articulations = [...signs].filter((c) => ARTICULATION[c]).map((c) => ARTICULATION[c]);
  const tuplet = inTuplet ? [Number(inTuplet), Number(timeOf || USUAL[inTuplet])] : null;
  const written = whole ? barTicks : RM.valueTicks(duration, dots.length);
  const tie = signs.includes("~");
  return {
    whole, rest: !names.length,
    notes: names.map(pitch),
    duration: whole ? "w" : duration, dots: whole ? 0 : dots.length,
    ticks: tuplet ? (written * tuplet[1]) / tuplet[0] : written,
    tie, slurs: [...signs].filter((c) => c === "(" || c === ")"),
    pins: [...signs].filter((c) => "<>|".includes(c)),
    ...(names.some((n) => n.endsWith("~")) && { ties: names.flatMap((n, i) => (n.endsWith("~") ? [i] : [])) }),
    ...(names.some((n) => n.startsWith("=")) && { carried: names.flatMap((n, i) => (n.startsWith("=") ? [i] : [])) }),
    ...(tuplet && { tuplet }),
    ...(graces && { graces: graces.split(",").map((chord) => chord.split("+").map(pitch)) }),
    ...(dynamic && { dynamic: dynamic[1] }),
    ...(ornament && { ornament: ORNAMENT[ornament] }),
    ...(articulations.length && { articulations }),
    ...(strokes && { tremolo: Number(strokes[1]) }),
    ...(pair && { tremoloPair: Number(pair[1]) }),
    ...(codes.includes("ar") && { arpeggio: true }),
  };
}

const blank = (ticks) => ({ skip: true, rest: false, notes: [], ticks, tie: false, slurs: [], pins: [] });
const wholeTicks = (ratio) => { const [n, d] = ratio.split("/"); return (SEMIBREVE * Number(n)) / Number(d); };

// Each voice's events throughout, blank in the bars it is missing from. A change of clef
// goes on the event it comes before, and on the first of each other voice from there on.
function voicesOf(music, barTicks) {
  const bars = music.split(" | ").map((bar) => bar.split(" ; ").map((voice) => voice.split(" ")));
  const count = Math.max(...bars.map((voices) => voices.length));
  const changes = [];
  const voices = Array.from({ length: count }, (_, v) => bars.flatMap((bar, b) => {
    let at = 0;
    return (bar[v] || []).flatMap((token) => {
      if (token.startsWith("clef:")) { changes.push({ at: b * barTicks + Math.round(at), clef: token.slice(5) }); return []; }
      const e = { ...(token.startsWith("s") ? blank(wholeTicks(token.slice(1))) : event(token, barTicks)), at: b * barTicks + Math.round(at), bar: b };
      at += e.ticks;
      return [e];
    }).concat(bar[v] ? [] : [{ ...blank(barTicks), at: b * barTicks, bar: b }]);
  }));
  voices.forEach((line) => changes.forEach(({ at, clef }) => {
    const next = line.find((e) => e.at >= at);
    if (next) next.clef = clef;
  }));
  return voices;
}

function sounds({ interval }, note) {
  if (!interval) return note;
  const [number, quality, dir] = interval;
  return M.transpose(note, number, quality, dir);
}

function read(extract) {
  const barTicks = RM.metre(extract.metre).bar;
  const names = extract.staves.map(({ name }) => name);
  // An aural excerpt, which has no kind, is written at the pitch it sounds, whatever plays it.
  const instruments = extract.kind ? instrumentsOf(names) : names.map((name) => ({ name, label: name, interval: null }));
  const parts = extract.staves.map(({ clef, key, music }, i) => {
    const voices = voicesOf(music, barTicks);
    voices.flat().forEach((e) => { e.sounding = e.notes.map((n) => sounds(instruments[i], n)); });
    return { clef, instrument: instruments[i], sig: key, voices, line: voices[0] };
  });
  return { ...extract, parts, barTicks, bars: extract.staves[0].music.split(" | ").length };
}

function slurs(events) {
  const out = [];
  const open = [];
  events.forEach((e, i) => {
    e.slurs.filter((c) => c === ")").forEach(() => {
      if (open.length) out.push([open.pop(), i]);
      else if (!out.some(([a]) => a === null)) out.push([null, i]);
    });
    e.slurs.filter((c) => c === "(").forEach(() => open.push(i));
  });
  if (open.length) out.push([open.pop(), null]);
  return out.filter(([a, b], i) => !out.slice(0, i).some(([c, d]) => a === c && b === d));
}

function hairpins(events) {
  const out = [];
  let open = null;
  events.forEach((e, i) => {
    if (open && (e.pins.length || e.dynamic)) { out.push([open[0], i, open[1]]); open = null; }
    const sign = e.pins.find((c) => c !== "|");
    if (sign) open = [i, sign === "<" ? "cresc" : "dim"];
  });
  return open ? out.concat([[open[0], null, open[1]]]) : out;
}

function heard(score) {
  return score.parts.flatMap(({ voices }, part) => {
    const notes = [];
    const tiedTo = new Map(); // moment and pitch -> the notes tied on to there
    const sounds = new Map(voices.flatMap((voice) => {
      const over = slurs(voice);
      return voice.map((e, i) => [e, staffSound.soundingPart(e.articulations, staffSound.slurAt(over, i))]);
    }));
    voices.flat().filter((e) => e.notes.length).sort((a, b) => a.at - b.at).forEach((e) => {
      const end = Math.round(e.at + e.ticks);
      e.sounding.forEach((n, i) => {
        if (e.carried && e.carried.includes(i)) return;
        const midi = M.spelledToMidi(n);
        const tied = tiedTo.get(`${e.at} ${midi}`) || [];
        // A unison that two voices hold is one tie to both, unless each has its own.
        let note = tied.length > 1 ? tied.pop() : tied[0];
        if (note) note.ticks = Math.max(note.ticks, end - note.at);
        else notes.push(note = { at: e.at, ticks: end - e.at, midi, part, sound: sounds.get(e) });
        if (!e.tie && !(e.ties && e.ties.includes(i))) return;
        const key = `${end} ${midi}`;
        tiedTo.set(key, [...(tiedTo.get(key) || []), note]);
      });
    });
    return notes;
  });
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

const pitchClasses = [...scales.values()].map((names) => new Set([...names].map(M.pitchClass)));

/** Whether every note heard from bar `from` up to bar `to` belongs to one major or minor key, however it is spelled. */
function isDiatonic(score, from, to) {
  const heard = soundingAt(score, from * score.barTicks, to * score.barTicks).map(({ note }) => M.pitchClass(M.spelledName(note)));
  return pitchClasses.some((scale) => heard.every((n) => scale.has(n)));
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
    const halfDiminished = size === 4 && chord.quality === "diminished" && M.interval(notes[0], notes[3]).quality === "minor";
    return M.numeralOf(degree, chord.quality).replace("°", halfDiminished ? "ø" : "°") + (size === 4 ? "7" : "") + M.POSITION_LETTER[chord.inversion];
  }
  return null;
}

const api = { read, slurs, hairpins, heard, soundingAt, chordAt, isDiatonic, keyAround, numeral };

export default api;
