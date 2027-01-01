// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* audio.js - the sound engine.
 *
 * Times every sound and plays it on sampled instruments (audio-sampler.js), or on a tiny
 * Web Audio synth where the piano's samples can't be had. Plays single notes, melodic/harmonic intervals,
 * scales and chords, plus raw-frequency playback for the tuning / harmonic-series
 * demos.
 *
 * Lifecycle is hardened against browser autoplay policy:
 *   - The AudioContext is created lazily and only on a user gesture.
 *   - `unlock()` (wired to the first click/keypress) resumes a suspended context.
 *   - Every play call is wrapped so a single audio failure never breaks a quiz.
 *   - One sound at a time: a play call stops whatever is sounding. Only the later
 *     phases of the same stimulus (`after()`) and on-screen piano keys (`key()`)
 *     add to it, and lines that sound together go in one `events()` call.
 *   - In a non-browser/Node context (tests) every call is a safe no-op.
 *
 * Default export: the module's API object.
 */
import music from "./music.js";
import click from "./click.js";
import audioSampler from "./audio-sampler.js";
import listeners from "./core/listeners.js";

const { listenerList } = listeners;

let ctx = null;
let master = null;
let enabled = true;
let scheduled = []; // pending setTimeout ids for multi-phase playback
let inPhase = false; // a phase scheduled with after() is running
let endsAt = 0; // when the sound now playing ends (Date.now() time)
let endTimer = null;
const voices = new Set(); // synth oscillators and clicks that have not yet ended
let steady = []; // the oscillators of the last freqChord()

// While the sampled piano decodes, sounds wait for it rather than switching
// timbre mid-exercise; the synth is used only if it never becomes ready. They wait
// for any other instruments they need too, and the piano stands in for one that never does.
const SAMPLES_WAIT_MS = 10000;
const SAMPLES_POLL_MS = 100;
const { START_LEAD_SEC, PLAYERS } = audioSampler;
const PIANO = [audioSampler.PIANO];
const givenUp = new Set(); // instruments no longer waited for, though used after all if they do load
let pendingSound = null; // { sampled, synth, secs, over, players, phases }, waiting for its instruments
let readyWaiters = [];
let waitTimer = null;
let waitStarted = 0;
const loadingListeners = listenerList();
const playingListeners = listenerList();
const cutListeners = listenerList();
const soundListeners = listenerList();
const enabledListeners = listenerList();

function AudioCtor() {
  return globalThis.AudioContext || null;
}

function isAvailable() {
  return !!AudioCtor();
}

// Create the context lazily; resume if the browser suspended it. Returns the
// context, or null when audio is unavailable (e.g. Node) - callers must handle.
function ensure() {
  const AC = AudioCtor();
  if (!AC) return null;
  try {
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended" && ctx.resume) ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// Resume audio on a user gesture (autoplay policy). Safe to call repeatedly.
function unlock() {
  const c = ensure();
  if (c && c.state === "suspended" && c.resume) {
    const p = c.resume();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }
  // Also unlock the piano context if it's been initialised. Gated on
  // `enabled` so a muted user's first click/keydown - which fires this
  // regardless of what they interacted with - doesn't trigger the piano's
  // lazy vendor-script download for sound they've opted out of.
  if (!enabled) return;
  if (audioSampler.preload) audioSampler.preload(PIANO);
  if (audioSampler.unlock) audioSampler.unlock();
}

// Fetches and decodes instruments, by default the piano, ahead of their first sound, unless sound is off.
function preload(players = PIANO) {
  if (enabled && isAvailable() && audioSampler.preload) audioSampler.preload(players);
}

const PARTIALS = 6;
let wave = null;
// A note with its first partials, each softer than the last. A triangle wave lacks the even ones,
// and beats between two notes come from the partials that nearly match.
function stringWave() {
  if (!wave) {
    const loudness = Float32Array.from({ length: PARTIALS + 1 }, (_, n) => (n ? 1 / n : 0));
    wave = ctx.createPeriodicWave(new Float32Array(PARTIALS + 1), loudness);
  }
  return wave;
}

function tone(freq, when, dur = 0.6, gain = 0.25, type = "triangle") {
  if (!ctx || !master || !Number.isFinite(freq)) return;
  try {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    if (type === "string") osc.setPeriodicWave(stringWave()); else osc.type = type;
    osc.frequency.value = freq;
    const a = 0.012, rel = 0.18;
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(gain, when + a);
    env.gain.setValueAtTime(gain, when + Math.max(a, dur - rel));
    env.gain.linearRampToValueAtTime(0, when + dur);
    osc.connect(env).connect(master);
    osc.onended = () => voices.delete(osc);
    voices.add(osc);
    osc.start(when);
    osc.stop(when + dur + 0.02);
    return osc;
  } catch {
    /* one bad tone must never break a session */
  }
}

// Those of `players` a sound has to wait for.
function awaited(players) {
  if (!enabled || !isAvailable()) return [];
  return players.filter((name) => !givenUp.has(name) && !audioSampler.isReady(name) && !audioSampler.hasFailed(name));
}

function isLoading() {
  return pendingSound !== null || readyWaiters.length > 0;
}

/**
 * Whether a sound is playing, waiting for its instruments to load, or has a later
 * phase to come. On-screen keys do not count, nor does anything where there is
 * no Web Audio to play it.
 */
function isPlaying() {
  return isAvailable() && ((pendingSound !== null && !pendingSound.over) || endTimer !== null || scheduled.length > 0);
}

// Returns a function that tells `listeners` what read() gives whenever it has changed.
function changeNotifier(read, listeners) {
  let last = false;
  return () => {
    const now = read();
    if (now === last) return;
    last = now;
    listeners.emit(now);
  };
}
const notifyLoading = changeNotifier(isLoading, loadingListeners);
const notifyPlaying = changeNotifier(isPlaying, playingListeners);
function notifyState() {
  notifyLoading();
  notifyPlaying();
}

/** Subscribe to the "waiting for instruments to load" state. Returns an unsubscribe. */
const onLoadingChange = loadingListeners.add;

/** Subscribe to isPlaying() changing. Returns an unsubscribe. */
const onPlayingChange = playingListeners.add;

/**
 * Subscribe to a sound being stopped before its end, by cancel() or by the
 * next sound, so a take waiting for it to finish can be called off. Returns an
 * unsubscribe.
 */
const onCut = cutListeners.add;

/**
 * Subscribe to every sound the app starts (prompts, on-screen keys),
 * so an open microphone can tell its take was not only the learner. Returns
 * an unsubscribe.
 */
const onSound = soundListeners.add;

// onEnabledChange(fn) calls fn whenever sound is turned on or off. Returns an unsubscribe.
const onEnabledChange = enabledListeners.add;

function notifySound() { soundListeners.emit(); }

function finishWaiting() {
  globalThis.clearInterval(waitTimer);
  waitTimer = null;
  const sound = pendingSound;
  pendingSound = null;
  const waiters = readyWaiters;
  readyWaiters = [];
  if (sound) {
    playNow(sound);
    sound.phases.forEach(({ fn, ms }) => after(fn, ms));
  }
  notifyState();
  waiters.forEach((resolve) => resolve(true));
}

function startWaiting() {
  if (waitTimer === null) {
    waitStarted = Date.now();
    waitTimer = globalThis.setInterval(() => {
      const isOver = Date.now() - waitStarted >= SAMPLES_WAIT_MS;
      const waiting = awaited(pendingSound ? pendingSound.players : PIANO);
      if (isOver) waiting.forEach((name) => givenUp.add(name));
      if (isOver || !waiting.length) finishWaiting();
    }, SAMPLES_POLL_MS);
  }
  notifyLoading();
}

// Extends the time the current sound is known to play for by one lasting `secs`.
function soundsFor(secs) {
  const until = Date.now() + (START_LEAD_SEC + secs) * 1000;
  if (until <= endsAt) return;
  endsAt = until;
  globalThis.clearTimeout(endTimer);
  endTimer = globalThis.setTimeout(() => {
    clearEnd();
    notifyPlaying();
  }, until - Date.now());
}

function clearEnd() {
  globalThis.clearTimeout(endTimer);
  endTimer = null;
  endsAt = 0;
}

// Never throws: one failed sound must not break a session.
function playNow({ sampled, synth, secs, over }) {
  const isSampled = sampled && enabled && isAvailable() && audioSampler.isReady();
  const engine = isSampled ? audioSampler : ensure();
  if (!engine) return;
  notifySound();
  if (!over) soundsFor(secs);
  try { (isSampled ? sampled : synth)(engine); } catch { /* see above */ }
}

// Plays a sound lasting `secs` seconds in place of any other, on sampled instruments
// when the piano and the `players` it names are ready. While they decode, it is held
// and played once they are. Without `sampled`, always plays on the synth. With `over`,
// it adds to what is sounding, and is dropped if it can't be heard before a sound that is waiting.
function dispatch(sampled, synth, secs, { over = false, players = [] } = {}) {
  if (!enabled || (over && pendingSound && !pendingSound.over && awaited(PIANO).length)) return;
  if (!over && !inPhase) halt();
  const sound = { sampled, synth, secs, over, players: PIANO.concat(players), phases: [] };
  if (sampled) preload(sound.players);
  if (sampled && awaited(sound.players).length) {
    pendingSound = sound;
    if (!over) waitStarted = Date.now();
    startWaiting();
  } else {
    playNow(sound);
  }
  notifyState();
}

/** Whether a sound would play immediately. */
function isReady() {
  return !awaited(PIANO).length;
}

/**
 * Resolves true once a sound would play immediately (the piano is ready, or
 * the synth is in use), or false if cancel() is called or another sound asked
 * for first. Lets timed
 * tasks start their response window when the sound starts, not before.
 */
function ready() {
  preload();
  if (isReady()) return Promise.resolve(true);
  return new Promise((resolve) => {
    readyWaiters.push(resolve);
    startWaiting();
  });
}

function freqList(notes) {
  const M = music;
  return notes.map((n) =>
    typeof n === "number" ? M.midiToFreq(n)
      : typeof n === "object" ? M.midiToFreq(M.spelledToMidi(n))
        : M.noteToFreq(n));
}

// Seconds `count` notes `step` apart last, each sounding for `dur`.
const evenSecs = (count, step, dur) => (count - 1) * step + dur;

function note(n, dur = 0.6, options) {
  dispatch((s) => s.note(n, dur), (c) => tone(freqList([n])[0], c.currentTime, dur), dur, options);
}

function synthClick(c, when, level) {
  const source = click.play(c, master, when, level);
  source.onended = () => voices.delete(source);
  voices.add(source);
}

function synthNotes(c, list) {
  const t0 = c.currentTime + START_LEAD_SEC;
  list.forEach(({ at, secs, notes, vel, isChord, isClick }) => {
    if (isClick) synthClick(c, t0 + at, vel);
    const gain = vel != null ? 0.32 * vel : (isChord ? 0.18 : 0.25);
    freqList(notes).forEach((f) => tone(f, t0 + at, secs, gain));
  });
}

// Plays the events() `list`. The other play calls use this rather than
// api.events(), which a slower replay wraps as it does them, stretching twice.
// An instrument there is no sound for is left to the piano.
function playEvents(events, beatSec, secs) {
  const list = events.map((e) => ({ ...e, player: PLAYERS.includes(e.player) ? e.player : undefined }));
  const inSeconds = () => list.map((e) => ({
    at: e.at * beatSec, secs: e.beats * beatSec * (e.sound != null ? e.sound : 0.88),
    notes: e.notes, vel: e.vel, isChord: !!e.isChord || e.notes.length > 1, player: e.player, isClick: !!e.click,
  }));
  const players = [...new Set(list.map((e) => e.player))].filter(Boolean);
  dispatch((s) => s.events(inSeconds()), (c) => synthNotes(c, inSeconds()), secs, { players });
}

// Notes `step` seconds apart from `from`, each sounding for the whole of `dur`.
const evenEvents = (notes, step, dur, from = 0) =>
  notes.map((n, i) => ({ at: from + i * step, beats: dur, notes: [n], sound: 1 }));

function sequence(notes, step = 0.42, dur = 0.46) {
  playEvents(evenEvents(notes, step, dur), 1, evenSecs(notes.length, step, dur));
}

// Play notes with per-note durations (in beats; 1 = crotchet) rather than a
// fixed step — needed for genuine rhythm patterns (mixed note values), as
// opposed to sequence()'s isochronous pulse. A `null` entry in notes is a
// rest: silent, but still advances the clock by its duration.
// `player` names the instrument, by default the piano.
function sequenceRhythm(notes, durations, beatSec = 0.5, velocities = undefined, player = undefined) {
  let at = 0;
  const list = notes.map((n, i) => {
    const event = { at, beats: durations[i] || 1, notes: n === null ? [] : [n], vel: velocities && velocities[i], player };
    at += event.beats;
    return event;
  });
  playEvents(list, beatSec, at * beatSec);
}

// A key pressed on the on-screen piano: sounds like note(), over whatever is
// playing.
function key(n, dur = 0.6) {
  note(n, dur, { over: true });
}

function chord(notes, dur = 1.1) {
  playEvents([{ at: 0, beats: dur, notes, sound: 1, isChord: true }], 1, dur);
}

// Overlapping groups of notes in one sound: each event is { at, beats, notes },
// timed in beats from the start, so a melody and its chords stay together.
// An optional `vel` (0-1) sets the event's loudness, and an optional `sound`
// (0-1) the fraction of its length that sounds (default 0.88), so a rendered
// performance can carry dynamics and articulation. `isChord` gives a lone note
// the level of a chord's. `player` names the instrument it sounds on
// (audio-sampler.js PLAYERS), which is the piano if left out. An event with `click`
// is a click of loudness `vel`, and has no notes.
function events(list, beatSec = 0.5) {
  playEvents(list, beatSec, Math.max(0, ...list.map((e) => e.at + e.beats)) * beatSec);
}

// freqSequence and freqChord use raw frequencies for physics demos (harmonic
// series, monochord) where exact Hz matters more than timbre — keep synthesis.
/** `type` is an oscillator's wave, or "string" for a note with partials. */
function freqSequence(freqs, step = 0.5, dur = 0.5, type = "triangle") {
  dispatch(null, (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    freqs.forEach((f, i) => tone(f, t0 + i * step, dur, 0.25, type));
  }, evenSecs(freqs.length, step, dur));
}

/** `levels` sets how loud each tone is, from 0 to 1. */
function freqChord(freqs, dur = 1.4, { type = "triangle", levels = freqs.map(() => 1) } = {}) {
  dispatch(null, (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    steady = freqs.map((f, i) => tone(f, t0, dur, 0.16 * levels[i], type));
  }, dur);
}

/** Slides the tones of a freqChord() that is sounding to new frequencies, one for each. */
function retune(freqs) {
  if (steady.length !== freqs.length) return;
  steady.forEach((osc, i) => { if (osc) osc.frequency.setTargetAtTime(freqs[i], ctx.currentTime, 0.03); });
}

// Play two note sequences back-to-back with a one-beat gap between them.
// `players` names the instrument for each line, by default the piano.
function sequencePair(notes1, notes2, step = 0.42, dur = 0.46, players = []) {
  const second = notes1.length * step + step;
  const on = (list, player) => list.map((e) => ({ ...e, player }));
  playEvents([...on(evenEvents(notes1, step, dur), players[0]), ...on(evenEvents(notes2, step, dur, second), players[1])], 1,
    evenSecs(notes1.length + 1 + notes2.length, step, dur));
}

function setEnabled(on) {
  const was = enabled;
  enabled = !!on;
  if (was && !enabled) cancel();
  if (was !== enabled) enabledListeners.emit();
}
function isEnabled() { return enabled; }

// Schedules a later phase of the stimulus being played, `ms` after its start;
// what it plays adds to the sound rather than replacing it. Unlike a bare
// setTimeout, a phase is ignored with sound off, waits with its sound
// for its instruments to load, and is dropped by cancel() and by the next sound, so
// it can't leak into whatever comes next.
function after(fn, ms) {
  if (!enabled) return;
  if (pendingSound) {
    pendingSound.phases.push({ fn, ms });
    return;
  }
  const id = globalThis.setTimeout(() => {
    scheduled = scheduled.filter((x) => x !== id);
    inPhase = true;
    try { fn(); } catch { /* never throw out of scheduled audio */ }
    inPhase = false;
    notifyPlaying();
  }, ms);
  scheduled.push(id);
  notifyPlaying();
}

// Stops what is sounding, queued on the audio clock, waiting for its instruments or
// still to come from after(), and turns away anything waiting on ready().
function halt() {
  const cut = isPlaying();
  scheduled.forEach((id) => globalThis.clearTimeout(id));
  scheduled = [];
  clearEnd();
  voices.forEach((osc) => {
    try { osc.stop(0); osc.disconnect(); } catch { /* already stopped */ }
  });
  voices.clear();
  steady = [];
  pendingSound = null;
  const waiters = readyWaiters;
  readyWaiters = [];
  waiters.forEach((resolve) => resolve(false));
  try { audioSampler.cancel(); } catch { /* ok */ }
  if (cut) cutListeners.emit();
}

/** Silence everything. */
function cancel() {
  halt();
  globalThis.clearInterval(waitTimer);
  waitTimer = null;
  notifyState();
}

const api = {
  START_LEAD_SEC,
  note, key, sequence, sequenceRhythm, sequencePair, chord, events, freqSequence, freqChord, retune,
  after, cancel, isPlaying, onPlayingChange, onCut, setEnabled, isEnabled, ensure, unlock, preload, isAvailable, ready, isReady, onLoadingChange, onSound, onEnabledChange,
};

export default api;
