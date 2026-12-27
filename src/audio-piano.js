/* audio-piano.js - sampled piano audio.
 *
 * Wraps the WebAudioFont player + FluidR3 GM piano soundfont to play
 * the notes audio.js, its only caller for playback, has timed. The
 * two vendor scripts (~1.4MB combined) are not part of the static import
 * graph - they are lazy-injected on first use so they never block first
 * paint. Until they finish loading, isReady() is false.
 *
 * Default export: the module's API object.
 */
import music from "./music.js";

// Notes are queued this far ahead, so that the first is not clipped. The synth
// (audio.js) does the same, as taps are timed from the first note of either.
const START_LEAD_SEC = 0.04;

const VENDOR_SCRIPTS = [
  "src/vendor/webaudiofont-player.js",
  "src/vendor/piano-fluidr3.js",
];
const PRESET_GLOBAL = "_tone_0000_FluidR3_GM_sf2_file";

let _ctx = null;
let _masterGain = null;
let _player = null;
let _instrument = null;
let _vendorRequested = false;
let _vendorFailed = false;

function vendorLoaded() {
  return typeof globalThis.WebAudioFontPlayer === "function" &&
         typeof globalThis[PRESET_GLOBAL] !== "undefined";
}

// The player decodes each sample zone asynchronously and silently drops any
// note queued before its zone has a buffer, so the piano only counts as
// ready once every zone is decoded. Asking starts the decode; audio.js holds
// its sounds until it finishes.
function isReady() {
  if (!vendorLoaded() || !createEngine()) return false;
  return _instrument.zones.every(function (zone) { return !!zone.buffer; });
}

// Inject the vendor <script> tags on first use instead of loading them
// eagerly. Idempotent - safe to call from every playback entry point.
// async=false on dynamically-created scripts preserves execution order
// without blocking the parser (unlike a plain synchronous <script> tag).
function loadVendor() {
  if (_vendorRequested || vendorLoaded()) return;
  const doc = globalThis.document;
  if (!doc || !doc.body) return;
  _vendorRequested = true;
  VENDOR_SCRIPTS.forEach(function (src, i) {
    const el = doc.createElement("script");
    el.src = src;
    el.async = false;
    if (i === VENDOR_SCRIPTS.length - 1) el.onload = function () { if (vendorLoaded()) createEngine(); };
    el.onerror = function () { _vendorFailed = true; };
    doc.body.appendChild(el);
  });
}

function hasFailed() {
  return _vendorFailed;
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
    _instrument = globalThis[PRESET_GLOBAL];
    _player.adjustPreset(_ctx, _instrument);
    return _ctx;
  } catch {
    _ctx = null;
    return null;
  }
}

function ensure() {
  loadVendor();
  if (!vendorLoaded()) return null;
  const ctx = createEngine();
  if (ctx && ctx.state === "suspended" && ctx.resume) {
    const p = ctx.resume();
    if (p && typeof p.catch === "function") p.catch(function () {});
  }
  return ctx;
}

function toMidi(n) {
  if (typeof n === "number") return Math.round(n);
  const M = music;
  if (!M) return 60;
  if (typeof n === "string") return Math.round(12 * Math.log2(M.noteToFreq(n) / 440) + 69);
  if (typeof n === "object") return M.spelledToMidi(n);
  return 60;
}

function queueNote(ctx, midi, when, dur, vol) {
  if (!_player || !_instrument) return;
  try {
    _player.queueWaveTable(ctx, _masterGain, _instrument, when, midi, dur, vol);
  } catch { /* one bad note must never break a session */ }
}

function note(n, dur) {
  const ctx = ensure();
  if (!ctx) return;
  queueNote(ctx, toMidi(n), ctx.currentTime + START_LEAD_SEC, dur, 1.0);
}

// Groups of notes, each { at, secs, notes, vel, isChord } with its start and length in seconds.
function events(list) {
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + START_LEAD_SEC;
  list.forEach(function ({ at, secs, notes, vel, isChord }) {
    const vol = vel != null ? vel : (isChord ? 0.7 : 1.0);
    notes.forEach(function (n) { queueNote(ctx, toMidi(n), t0 + at, secs, vol); });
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

const api = {
  START_LEAD_SEC: START_LEAD_SEC,
  note: note,
  events: events,
  cancel: cancel,
  unlock: unlock,
  isReady: isReady,
  hasFailed: hasFailed,
  preload: loadVendor,
};

export default api;
