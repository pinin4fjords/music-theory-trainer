// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/aural/excerpts.js - short excerpts of public-domain music for the
 * transfer stage of contextual aural questions.
 *
 * The notes come from machine-readable editions by scripts/excerpts/build.py,
 * never from memory, and live in two generated data files: excerpts-data.js
 * (facts read from the scores) and excerpts-analysed.js (cadence, modulation
 * and key facts from human harmonic analyses, under their own licence).
 *
 * The files load in the background with load() (content/real-music.js). Question generators are
 * synchronous and seeded, so whether excerpts are available must not change
 * while a session runs: views that build sessions wait for load() to settle
 * first, matching() refuses to answer before then, and a failed load settles
 * to no excerpts (questions then use generated phrases). version() names the
 * loaded data, so a saved session can tell whether it would rebuild the same
 * questions.
 *
 * Each excerpt carries:
 *   id, composer, lifespan, work
 *   metre, beatsPerBar, beatUnit, tempo: { marking, bpm }, with bpm in crotchets a
 *               minute, whatever the beat. speed() is what it is played at
 *   staves:     the music as its edition prints it, { name, clef, key, music } for each
 *               stave from the top, in the form content/score-reading.js reads. What is
 *               heard is worked out from it.
 *   voices:     "melody", "inner" or "bass" for each stave, or null for one that only
 *               copies another, where they are not the usual: the top stave the melody,
 *               the lowest the bass
 *   stop:       where the excerpt ends, if that is before the end of its last bar
 *   marks:      dynamics, hairpins and texts with their positions
 *   facts:      what questions may ask about it, each checked against the
 *               notes by test/excerpts.test.js; a tonality comes with its
 *               key, { key, mode, chords }, the chords being the perfect
 *               cadence that confirms it (read from the notes, or named by
 *               a harmonic analysis)
 *   provenance: source corpus, file, licence and public-domain reason
 * Positions are in ticks from the excerpt's start, TPQ to the quarter note.
 *
 * Default export: the module's API object.
 */
import RM from "../../rhythm-model.js";
import realMusic from "../real-music.js";
import reading from "../score-reading.js";
import helpers from "../helpers.js";
import performance from "./performance.js";

const TPQ = 48;

// Where the excerpts' notes and analyses come from, credited to learners
// (the Credits page and each excerpt's explanation).
const SOURCES = [
  { name: "OpenScore Lieder", url: "https://github.com/OpenScore/Lieder", licence: "CC0 1.0", what: "songs", one: "a song" },
  { name: "OpenScore String Quartets", url: "https://github.com/OpenScore/StringQuartets", licence: "CC0 1.0", what: "string quartets", one: "a string quartet" },
  { name: "Mutopia Project", url: "https://www.mutopiaproject.org/", licence: "CC0 1.0", what: "pieces and full scores, from Buxtehude to Joplin" },
  { name: "When in Rome", by: "Mark Gotham et al.", url: "https://github.com/MarkGotham/When-in-Rome", licence: "CC BY-SA 4.0", what: "harmonic analyses of the songs and of Haydn's Op. 20 quartets, for the cadence, key and modulation questions" },
  { name: "Haydn Op. 20 analyses", by: "Néstor Nápoles López", url: "https://github.com/napulen/haydn_op20_harm", licence: "Apache 2.0", what: "the quartet analyses included in When in Rome" },
];

const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
const VOICES = ["melody", "inner", "bass"];
const TICK = RM.TICKS_PER_CROTCHET / TPQ;

const { load, settled } = realMusic;
const failed = () => realMusic.failed("excerpts");

const all = () => /** @type {any[]} */ (realMusic.data().plain.EXCERPTS).concat(realMusic.data().analysed.EXCERPTS);

function version() {
  if (!settled()) return "pending";
  if (failed()) return "failed";
  const { plain, analysed } = realMusic.data();
  return `${plain.VERSION}+${analysed.VERSION}`;
}

// Excerpts with a fact under `use`, optionally narrowed by `test(excerpt)`.
function matching(use, test) {
  if (!settled()) throw new Error("excerpts.matching() called before excerpts.load() settled");
  return all().filter((ex) => ex.facts && ex.facts[use] != null && (!test || test(ex)));
}

const voicesOf = (ex) => ex.voices
  || ex.staves.map((_, i) => (i === 0 ? "melody" : i === ex.staves.length - 1 ? "bass" : "inner"));

const byId = (id) => all().find((ex) => ex.id === id);

// The excerpt's notes as events for content/aural/performance.js, with
// times in quarter notes, and those of its melody alone, which are quicker to find.
const events = helpers.kept(heardIn);
const melody = helpers.kept((ex) => heardIn({ ...ex, staves: ex.staves.filter((_, i) => voicesOf(ex)[i] === "melody"), voices: ["melody"] }));

function heardIn(ex) {
  const voices = voicesOf(ex);
  const stop = ex.stop ? ex.stop * TICK : Infinity;
  const out = new Map(); // two voices of a stave that meet on a note sound it once
  reading.heard(reading.read(ex)).filter((n) => voices[n.part] && n.at < stop).forEach(({ at, ticks, midi, part }) => {
    const length = Math.min(ticks, stop - at);
    out.set([at, length, midi, voices[part]].join(), { at, length, midi, voice: voices[part] });
  });
  return [...out.values()]
    .sort((a, b) => a.at - b.at || a.length - b.length || a.midi - b.midi || VOICES.indexOf(a.voice) - VOICES.indexOf(b.voice))
    .map(({ at, length, midi, voice }) => ({ at: at / RM.TICKS_PER_CROTCHET, beats: length / RM.TICKS_PER_CROTCHET, notes: [midi], voice }));
}

// The excerpt as a score for content/aural/performance.js.
function score(ex) {
  return { beatsPerBar: ex.beatsPerBar, beatUnit: ex.beatUnit, events: events(ex) };
}

// How many crotchets an excerpt lasts, and how many times something is struck in it.
const extent = helpers.kept((ex) => {
  const list = events(ex);
  return { crotchets: performance.end(list), strikes: new Set(list.map((e) => e.at)).size };
});

// The speed to play an excerpt at for someone hearing it once, in crotchets a minute: its
// own, or the fastest that can be followed. Music that may hurry starts slower, to leave room.
const FASTEST = {
  steady: { bpm: 168, strikesPerSec: 7 },
  hurrying: { bpm: 108, strikesPerSec: 5 },
};
function speed(ex, mayHurry = false) {
  const most = FASTEST[mayHurry ? "hurrying" : "steady"];
  const { crotchets, strikes } = extent(ex);
  return Math.min(ex.tempo.bpm, most.bpm, (crotchets * 60 * most.strikesPerSec) / strikes);
}

// The excerpts that last long enough to judge, chosen as matching() does. The notes may end
// before the last bar does, but need reading only where the bars leave it in doubt.
const LEAST_SEC = 3.5;
const SURE_SEC = 1.5 * LEAST_SEC;
function lasting(use, test) {
  const barsLast = (ex) => (bars(ex) * ex.beatsPerBar * ex.beatUnit * 60) / Math.min(ex.tempo.bpm, FASTEST.steady.bpm);
  return matching(use, test).filter((ex) => barsLast(ex) >= SURE_SEC || (extent(ex).crotchets * 60) / speed(ex) >= LEAST_SEC);
}

// What sort of piece the excerpt is from, as in "a song".
const kindOf = (ex) => SOURCES.find((s) => s.name === ex.provenance.corpus)?.one || "a piece";

const bars = (ex) => ex.staves[0].music.split(" | ").length;

// Learner-facing credit for an excerpt: composer, dates and work, `note`
// (what was changed for printing, if anything), and the edition and analysis
// it was taken from.
function credit(ex, note) {
  const p = ex.provenance;
  const source = SOURCES.find((s) => s.name === p.corpus);
  const edition = source ? `${link(p.url || source.url, source.name)} edition, ${source.licence}` : p.corpus;
  const analysis = p.analysis ? SOURCES.find((s) => p.analysis.startsWith(s.name)) : null;
  // An analyst whose analyses are listed on their own has their own licence too.
  const own = SOURCES.find((s) => p.analyst && s.by === p.analyst);
  const analyst = own ? `${link(own.url, own.by)} (${own.licence})` : p.analyst;
  return `<p class="muted text-small excerpt-credit">${ex.composer} (${ex.lifespan}): ${helpers.ended(ex.work)} ${note ? `${note} ` : ""}`
    + `<span class="excerpt-source">From the ${edition}`
    + (analysis
      ? `; cadences and keys adapted from the analysis ${analyst ? `by ${analyst} ` : ""}in ${link(analysis.url, analysis.name)} (${analysis.by}), ${analysis.licence}`
      : "")
    + `.</span></p>`;
}

const api = { TPQ, SOURCES, link, load, settled, version, failed, matching, lasting, byId, voicesOf, events, melody, score, extent, speed, bars, kindOf, credit };

export default api;
