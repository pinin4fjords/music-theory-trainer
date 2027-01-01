// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* staff-sound.js - what a written stave sounds like.
 *
 * Default export: the module's API object.
 *   soundOf(spec, players?) -> the event list audio.events() plays for a StaffSpec
 *                    (notation.js), timed in crotchet beats from the start:
 *                    every voice of every stave, ties joined and tuplets
 *                    squeezed, staccato notes cut short and slurred ones joined.
 *                    Ornaments and grace notes are not played out.
 *                    `players` names what it sounds on (audio-sampler.js PLAYERS):
 *                    one instrument, or a list with one for each stave, or in place
 *                    of that a list with one for each of its voices, or for each note of its
 *                    chords from the top down. Any left out is the piano.
 *   soundingPart(signs, slur) -> the fraction of a note that sounds under those
 *                    articulation signs, or undefined for the usual. `slur` is
 *                    "joined" for a note slurred to the next, "last" for the end
 *                    of a slur, or nothing
 *   slurAt(slurs, i) -> that place in a slur, for the `i`th note of a voice
 *   startsOf(spec) -> the beat that each note or chord is reached,
 *                    tied ones included, in the order they are drawn
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

const crotchets = (ticks) => ticks / RM.TICKS_PER_CROTCHET;

// A double bass sounds an octave below its part. Instruments built in a key are heard at
// the written pitch, so that the ear agrees with the key on the stave.
const OCTAVES_DOWN = { "double bass": 1 };

// The fraction of a note that sounds under a sign that shortens it, and under a dot within a slur.
const SHORTENED = { staccatissimo: 0.25, staccato: 0.4 };
const SLURRED_DOT = 0.7;

function soundingPart(signs, slur) {
  const sign = [].concat(signs || []).find((name) => SHORTENED[name]);
  if (sign) return slur && sign === "staccato" ? SLURRED_DOT : SHORTENED[sign];
  return slur === "joined" ? 1 : undefined;
}

// Where the `i`th note comes in the slurs over it. An end of null is beyond the stave.
function slurAt(slurs = [], i) {
  const over = slurs.filter(([from, to]) => i >= (from ?? 0) && i <= (to ?? Infinity));
  return over.some(([, to]) => to !== i) ? "joined" : over.length ? "last" : undefined;
}

function voiceEvents(voice, stave, v, player = undefined) {
  // The first voice's marks are the stave's own; a stave without `lower` shares its bar lines.
  const { tuplets, slurs, barlines = stave.barlines } = (v ? (stave.lower || [])[v - 1] : stave) || {};
  const columns = voice.map((c) => (Array.isArray(c) ? c : [c]));
  const heads = columns.map(([head]) => head);
  const spans = RM.spans({
    events: heads.map((h) => ({ duration: h.duration || "q", dots: h.dots || 0 })),
    tuplets,
  });
  const barEnds = new Set([-1, ...(barlines || []), columns.length - 1]);
  // A semibreve rest alone in a bar lasts the bar, whatever the metre.
  const fillsBar = (i) => stave.timeSignature && heads[i].rest && heads[i].duration === "w" && barEnds.has(i - 1) && barEnds.has(i);
  const down = OCTAVES_DOWN[player] || 0;
  const out = [];
  let shift = 0;
  columns.forEach((col, i) => {
    const [start, end] = spans[i];
    if (fillsBar(i)) shift += RM.metre(stave.timeSignature).bar - (end - start);
    if (heads[i].rest || heads[i].gap) return;
    const beats = crotchets(end - start);
    const sound = soundingPart(heads[i].articulation, slurAt(slurs, i));
    if (i > 0 && heads[i - 1].tieToNext) out[out.length - 1].beats += beats;
    else out.push({ at: crotchets(start + shift), beats, notes: col.map((n) => M.spelled(n.letter, n.accidental, n.octave - down)),
      ...(player && { player }), ...(sound && { sound }) });
  });
  return out;
}

const nth = (players, i) => (Array.isArray(players) ? players[i] : players);

const sharedOut = (players) => (event) => M.byPitch(event.notes).reverse().map((n, i) => ({ ...event, notes: [n], player: players[i] }));

function staveEvents(stave, players) {
  if (stave.voices) return stave.voices.flatMap((voice, v) => voiceEvents(voice, stave, v, nth(players, v)));
  const notes = stave.notes || [];
  return Array.isArray(players) ? voiceEvents(notes, stave, 0).flatMap(sharedOut(players)) : voiceEvents(notes, stave, 0, players);
}

/** @param {string | Array<string | string[] | undefined>} [players] */
function soundOf(spec, players) {
  return (spec.staves || [spec]).flatMap((stave, s) => staveEvents(stave, nth(players, s)));
}

const untied = (column) => [].concat(column).map((head) => ({ ...head, tieToNext: false }));

function startsOf(spec) {
  return (spec.staves || [spec]).flatMap((stave) => (stave.voices || [stave.notes]).flatMap((voice, v) => voiceEvents(voice.map(untied), stave, v)).map(({ at }) => at));
}

const api = { soundOf, soundingPart, slurAt, startsOf };

export default api;
