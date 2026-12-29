// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* audio-sampler.js - sampled instruments: the piano, and those of an orchestra.
 *
 * Wraps the WebAudioFont player and presets made from the FluidR3 GM soundfont to
 * play the notes that audio.js, its only caller for playback, has timed. The vendor
 * scripts are not part of the static import graph: the player and the piano (~1.4MB
 * combined) are injected on first use, so they never block first paint, and each
 * other instrument the first time something is played on it.
 *
 * Default export: the module's API object.
 *   PLAYERS             the instruments that events() can name
 *   preload(names)      asks for instruments' samples, by default the piano's
 *   isReady(name)       whether an instrument, by default the piano, can sound
 *   hasFailed(name)     whether its script could not be loaded
 *   note(n, dur), events(list), cancel(), unlock()
 */
import music from "./music.js";

// Notes are queued this far ahead, so that the first is not clipped. The synth
// (audio.js) does the same, as taps are timed from the first note of either.
const START_LEAD_SEC = 0.04;

const PIANO = "piano";
const PLAYER_SCRIPT = "src/vendor/webaudiofont-player.js";
const preset = (program, script, level) => ({ script, global: `_tone_${program}_FluidR3_GM_sf2_file`, level });

// Every preset is recorded about as loud as it can be, and a bowed or blown note keeps
// that up where a piano's dies away. `level` brings them to one loudness, low enough
// for a quartet of them to play at once without distorting.
const PRESETS = {
  [PIANO]: preset("0000", "src/vendor/piano-fluidr3.js", 1),
  flute: preset("0730", "src/vendor/instruments/flute-fluidr3.js", 0.42),
  oboe: preset("0680", "src/vendor/instruments/oboe-fluidr3.js", 0.45),
  clarinet: preset("0710", "src/vendor/instruments/clarinet-fluidr3.js", 0.45),
  bassoon: preset("0700", "src/vendor/instruments/bassoon-fluidr3.js", 0.45),
  horn: preset("0600", "src/vendor/instruments/horn-fluidr3.js", 0.65),
  trumpet: preset("0560", "src/vendor/instruments/trumpet-fluidr3.js", 0.8),
  trombone: preset("0570", "src/vendor/instruments/trombone-fluidr3.js", 0.48),
  tuba: preset("0580", "src/vendor/instruments/tuba-fluidr3.js", 0.5),
  timpani: preset("0470", "src/vendor/instruments/timpani-fluidr3.js", 0.8),
  violin: preset("0400", "src/vendor/instruments/violin-fluidr3.js", 0.5),
  viola: preset("0410", "src/vendor/instruments/viola-fluidr3.js", 0.48),
  cello: preset("0420", "src/vendor/instruments/cello-fluidr3.js", 0.62),
  "double bass": preset("0430", "src/vendor/instruments/double-bass-fluidr3.js", 0.58),
  voice: preset("0520", "src/vendor/instruments/voice-fluidr3.js", 0.8),
};
const PLAYERS = Object.keys(PRESETS);

let _ctx = null;
let _masterGain = null;
let _player = null;
const _requested = new Set(); // scripts
const _failed = new Set(); // scripts
const _prepared = new Set(); // instruments whose samples are decoded, or being decoded

function vendorLoaded(name) {
  return typeof globalThis.WebAudioFontPlayer === "function" &&
         typeof globalThis[PRESETS[name].global] !== "undefined";
}

// The player fades any note over about five seconds where a preset asks for its default
// envelope, as the clarinet's does, and plays a note above the top zone on the lowest one.
function holdNotes({ zones }) {
  zones.forEach(function (zone) { zone.ahdsr = false; });
  const top = zones.reduce((a, b) => (b.keyRangeHigh > a.keyRangeHigh ? b : a));
  top.keyRangeHigh = 127;
}

// The player decodes each sample zone asynchronously and silently drops any
// note queued before its zone has a buffer, so an instrument only counts as
// ready once every zone is decoded. Asking starts the decode; audio.js holds
// its sounds until it finishes.
function isReady(name = PIANO) {
  if (!vendorLoaded(name) || !createEngine()) return false;
  try {
    return decode(name).zones.every(function (zone) { return !!zone.buffer; });
  } catch {
    return false;
  }
}

function decode(name) {
  const instrument = globalThis[PRESETS[name].global];
  if (!_prepared.has(name)) {
    _prepared.add(name);
    if (name !== PIANO) holdNotes(instrument);
    _player.adjustPreset(_ctx, instrument);
  }
  return instrument;
}

// Inject the vendor <script> tags on first use instead of loading them
// eagerly. Idempotent - safe to call from every playback entry point.
// async=false on dynamically-created scripts preserves execution order
// without blocking the parser (unlike a plain synchronous <script> tag).
function preload(names = [PIANO]) {
  const doc = globalThis.document;
  if (!doc || !doc.body) return;
  names.filter((name) => !vendorLoaded(name)).forEach(function (name) {
    if (typeof globalThis.WebAudioFontPlayer !== "function") inject(doc, PLAYER_SCRIPT);
    const { script } = PRESETS[name];
    inject(doc, script, function () {
      if (!vendorLoaded(name)) return fail(script);
      _failed.delete(script);
      isReady(name); // starts the decode
    });
  });
}

// A script that failed is asked for again by the next sound to need it, which does not wait for it.
function fail(src) {
  _failed.add(src);
  _requested.delete(src);
}

function inject(doc, src, onload = function () { _failed.delete(src); }) {
  if (_requested.has(src)) return;
  _requested.add(src);
  const el = doc.createElement("script");
  el.src = src;
  el.async = false;
  el.onload = onload;
  el.onerror = function () { fail(src); };
  doc.body.appendChild(el);
}

function hasFailed(name = PIANO) {
  return _failed.has(PLAYER_SCRIPT) || _failed.has(PRESETS[name].script);
}

// Back online, a sound waits for its samples as if they had never failed.
if (globalThis.addEventListener) {
  globalThis.addEventListener("online", function () { _failed.clear(); });
}

function createEngine() {
  if (_ctx) return _ctx;
  const AC = globalThis.AudioContext;
  if (!AC) return null;
  try {
    _ctx = new AC();
    _masterGain = _ctx.createGain();
    _masterGain.gain.value = 0.8;
    _masterGain.connect(_ctx.destination);
    _player = new globalThis.WebAudioFontPlayer();
    return _ctx;
  } catch {
    _ctx = null;
    return null;
  }
}

function ensure() {
  preload();
  if (!vendorLoaded(PIANO) || !createEngine()) return null;
  if (_ctx.state === "suspended" && _ctx.resume) {
    const p = _ctx.resume();
    if (p && typeof p.catch === "function") p.catch(function () {});
  }
  return _ctx;
}

function toMidi(n) {
  if (typeof n === "number") return Math.round(n);
  if (typeof n === "string") return Math.round(12 * Math.log2(music.noteToFreq(n) / 440) + 69);
  if (typeof n === "object") return music.spelledToMidi(n);
  return 60;
}

function queueNote(ctx, name, midi, when, dur, vol) {
  const { global, level } = PRESETS[name];
  try {
    _player.queueWaveTable(ctx, _masterGain, globalThis[global], when, midi, dur, vol * level);
  } catch { /* one bad note must never break a session */ }
}

function note(n, dur) {
  const ctx = ensure();
  if (!ctx) return;
  queueNote(ctx, PIANO, toMidi(n), ctx.currentTime + START_LEAD_SEC, dur, 1.0);
}

// Groups of notes, each { at, secs, notes, vel, isChord, player } with its start and length
// in seconds. The piano stands in for a `player` that is not ready.
function events(list) {
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + START_LEAD_SEC;
  const ready = new Set(list.map((e) => e.player).filter((name) => name && isReady(name)));
  list.forEach(function ({ at, secs, notes, vel, isChord, player }) {
    const vol = vel != null ? vel : (isChord ? 0.7 : 1.0);
    notes.forEach(function (n) { queueNote(ctx, ready.has(player) ? player : PIANO, toMidi(n), t0 + at, secs, vol); });
  });
}

function cancel() {
  if (_ctx && _player) {
    try { _player.cancelQueue(_ctx); } catch { /* ignore */ }
  }
}

function unlock() {
  ensure();
}

const api = { START_LEAD_SEC, PIANO, PLAYERS, note, events, cancel, unlock, isReady, hasFailed, preload };

export default api;
