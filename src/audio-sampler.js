// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* audio-sampler.js - sampled instruments: the piano, and those of an orchestra.
 *
 * Wraps the WebAudioFont player to play the notes that audio.js, its only caller for
 * playback, has timed. The piano is made from the Salamander Grand Piano
 * (scripts/piano/build.py) and the rest are from the FluidR3 GM soundfont. The vendor
 * scripts are not part of the static import graph: the player and the piano (~3MB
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
import click from "./click.js";

// Notes are queued this far ahead, so that the first is not clipped. The synth
// (audio.js) does the same, as taps are timed from the first note of either.
const START_LEAD_SEC = 0.04;

const PIANO = "piano";
const PLAYER_SCRIPT = "src/vendor/webaudiofont-player.js";
const preset = (program, script, level) => ({ script, global: `_tone_${program}_FluidR3_GM_sf2_file`, level });

// The piano was recorded struck at medium strength, firmly and as hard as can be: the loudness
// below which each of the first two is used. A note with no loudness of its own is struck firmly.
const LAYERS_BELOW = [0.35, 0.65];
const FIRM = 1;

// The piano's recordings last seconds each, and there are three of every note. Decoded at
// this rate rather than the device's they take a third less memory, and lose nothing below 16kHz.
const PIANO_RATE = 32000;

// Every preset is recorded about as loud as it can be, and a bowed or blown note keeps
// that up where a piano's dies away. `level` brings them to one loudness, low enough
// for a quartet of them to play at once without distorting. The piano's comes with its recordings.
const PRESETS = {
  [PIANO]: { script: "src/vendor/piano-salamander.js", global: "_piano_salamander" },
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

// Loud music adds up to nearly twice what a device can play. The limiter turns down only
// peaks near the top, so that they don't distort.
const LIMITER = { threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.1 };
// Undoes the gain that Web Audio's compressor adds of its own accord: 0.6 of the 2.85dB it
// takes off a full-scale sound.
const LIMITER_GAIN = 0.82;

let _ctx = null;
let _masterGain = null;
let _player = null;
const _requested = new Set(); // scripts
const _failed = new Set(); // scripts
const _prepared = new Set(); // instruments whose samples are decoded, or being decoded
const _clicks = new Set(); // clicks that have not yet ended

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

const layersOf = (name) => {
  const instrument = globalThis[PRESETS[name].global];
  return instrument.layers || [instrument];
};

// The player decodes each sample zone asynchronously and silently drops any
// note queued before its zone has a buffer, so an instrument only counts as
// ready once every zone is decoded. Asking starts the decode; audio.js holds
// its sounds until it finishes.
function isReady(name = PIANO) {
  if (!vendorLoaded(name) || !createEngine()) return false;
  try {
    decode(name);
    return layersOf(name).every(({ zones }) => zones.every((zone) => !!zone.buffer));
  } catch {
    return false;
  }
}

function decode(name) {
  if (_prepared.has(name)) return;
  _prepared.add(name);
  const decoder = name === PIANO ? new globalThis.OfflineAudioContext(1, 1, PIANO_RATE) : _ctx;
  layersOf(name).forEach(function (layer) {
    if (name !== PIANO) holdNotes(layer);
    _player.adjustPreset(decoder, layer);
    // The player has taken its own copy, and the encoded one runs to megabytes.
    layer.zones.forEach(function (zone) { delete zone.file; });
  });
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

// A node whose output, kept below full scale, goes to the device.
function limiter(ctx) {
  const node = ctx.createDynamicsCompressor();
  Object.entries(LIMITER).forEach(([name, value]) => { node[name].value = value; });
  const gain = ctx.createGain();
  gain.gain.value = LIMITER_GAIN;
  node.connect(gain);
  gain.connect(ctx.destination);
  return node;
}

function createEngine() {
  if (_ctx) return _ctx;
  const AC = globalThis.AudioContext;
  if (!AC) return null;
  try {
    _ctx = new AC();
    _masterGain = _ctx.createGain();
    _masterGain.gain.value = 0.8;
    _masterGain.connect(limiter(_ctx));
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

function layerFor(name, vel) {
  const layers = layersOf(name);
  if (layers.length === 1) return layers[0];
  if (vel == null) return layers[FIRM];
  return layers[LAYERS_BELOW.filter((limit) => vel >= limit).length];
}

// `vel` is the loudness asked for, if any, and `vol` how loud to play.
function queueNote(ctx, name, midi, when, dur, vel, vol) {
  const level = PRESETS[name].level ?? globalThis[PRESETS[name].global].level;
  try {
    _player.queueWaveTable(ctx, _masterGain, layerFor(name, vel), when, midi, dur, vol * level);
  } catch { /* one bad note must never break a session */ }
}

function note(n, dur) {
  const ctx = ensure();
  if (!ctx) return;
  queueNote(ctx, PIANO, toMidi(n), ctx.currentTime + START_LEAD_SEC, dur, null, 1.0);
}

function queueClick(ctx, when, vel) {
  try {
    const source = click.play(ctx, _masterGain, when, vel);
    source.onended = function () { _clicks.delete(source); };
    _clicks.add(source);
  } catch { /* as for a note */ }
}

// Groups of notes, each { at, secs, notes, vel, isChord, player, isClick } with its start and length
// in seconds. The piano stands in for a `player` that is not ready.
function events(list) {
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + START_LEAD_SEC;
  const ready = new Set(list.map((e) => e.player).filter((name) => name && isReady(name)));
  list.forEach(function ({ at, secs, notes, vel, isChord, player, isClick }) {
    if (isClick) queueClick(ctx, t0 + at, vel);
    const vol = vel != null ? vel : (isChord ? 0.7 : 1.0);
    notes.forEach(function (n) { queueNote(ctx, ready.has(player) ? player : PIANO, toMidi(n), t0 + at, secs, vel, vol); });
  });
}

function cancel() {
  if (_ctx && _player) {
    try { _player.cancelQueue(_ctx); } catch { /* ignore */ }
  }
  _clicks.forEach(function (source) { source.stop(); });
  _clicks.clear();
}

function unlock() {
  ensure();
}

const api = { START_LEAD_SEC, PIANO, PLAYERS, note, events, cancel, unlock, isReady, hasFailed, preload };

export default api;
