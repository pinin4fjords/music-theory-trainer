/* audio.js - the sound engine.
 *
 * A tiny Web Audio synth (oscillator + ADSR gain) with no audio files, so the app
 * stays self-contained and offline. Plays single notes, melodic/harmonic intervals,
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
import audioPiano from "./audio-piano.js";

let ctx = null;
let master = null;
let enabled = true;
let scheduled = []; // pending setTimeout ids for multi-phase playback
let inPhase = false; // a phase scheduled with after() is running
let endsAt = 0; // when the sound now playing ends (Date.now() time)
let endTimer = null;
const voices = new Set(); // synth oscillators that have not yet ended

// While the sampled piano decodes, sounds wait for it rather than switching
// timbre mid-exercise; the synth is used only if it never becomes ready.
const PIANO_WAIT_MS = 10000;
const PIANO_POLL_MS = 100;
// Notes are queued this far ahead, so that the first is not clipped.
const START_LEAD_SEC = 0.04;
let pianoFailed = false;
let pendingSound = null; // { piano, synth, secs, over, phases }, waiting for the piano
let readyWaiters = [];
let waitTimer = null;
let waitStarted = 0;
// A set of subscribers; add() returns an unsubscribe. emit() iterates a copy
// because a listener may unsubscribe while being notified.
function listenerList() {
  const fns = [];
  return {
    add(fn) {
      fns.push(fn);
      return () => {
        const i = fns.indexOf(fn);
        if (i >= 0) fns.splice(i, 1);
      };
    },
    emit(arg) { fns.slice().forEach((fn) => { try { fn(arg); } catch { /* ok */ } }); },
  };
}
const loadingListeners = listenerList();
const playingListeners = listenerList();
const cutListeners = listenerList();
const soundListeners = listenerList();
const enabledListeners = listenerList();

function AudioCtor() {
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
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
  const piano = audioPiano;
  if (piano && piano.preload) piano.preload();
  if (piano && piano.unlock) piano.unlock();
}

function tone(freq, when, dur = 0.6, gain = 0.25, type = "triangle") {
  if (!ctx || !master || !Number.isFinite(freq)) return;
  try {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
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
  } catch {
    /* one bad tone must never break a session */
  }
}

function pianoEngine() {
  if (!enabled || !isAvailable()) return null;
  const p = audioPiano;
  if (!p) return null;
  if (p.preload) p.preload();
  // A piano given up on is used after all if it does load.
  return pianoFailed && !p.isReady() ? null : p;
}

function isLoading() {
  return pendingSound !== null || readyWaiters.length > 0;
}

/**
 * Whether a sound is playing, waiting for the piano to load, or has a later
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

/** Subscribe to the "waiting for the piano" state. Returns an unsubscribe. */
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
      const p = pianoEngine();
      if (!p || p.isReady()) return finishWaiting();
      if (p.hasFailed() || Date.now() - waitStarted >= PIANO_WAIT_MS) {
        pianoFailed = true;
        finishWaiting();
      }
    }, PIANO_POLL_MS);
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
function playNow({ piano, synth, secs, over }) {
  const p = piano && pianoEngine();
  const engine = p && p.isReady() ? p : ensure();
  if (!engine) return;
  notifySound();
  if (!over) soundsFor(secs);
  try { (engine === p ? piano : synth)(engine); } catch { /* see above */ }
}

// Plays a sound lasting `secs` seconds in place of any other, on the piano when
// its samples are ready. While they decode, it is held and played once they
// are. Without `piano`, always plays on the synth. With `over`, it adds to
// what is sounding, and is dropped if another sound is waiting for the piano.
function dispatch(piano, synth, secs, { over = false } = {}) {
  if (!enabled || (over && pendingSound && !pendingSound.over)) return;
  if (!over && !inPhase) halt();
  const sound = { piano, synth, secs, over, phases: [] };
  const p = piano && pianoEngine();
  if (p && !p.isReady()) {
    pendingSound = sound;
    startWaiting();
  } else {
    playNow(sound);
  }
  notifyState();
}

/**
 * Resolves true once a sound would play immediately (the piano is ready, or
 * the synth is in use), or false if cancel() is called or another sound asked
 * for first. Lets timed
 * tasks start their response window when the sound starts, not before.
 */
function ready() {
  const p = pianoEngine();
  if (!p || p.isReady()) return Promise.resolve(true);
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
  dispatch((p) => p.note(n, dur), (c) => tone(freqList([n])[0], c.currentTime, dur), dur, options);
}

// `velocities`, when given, is a per-note loudness multiplier (0-1) used for
// metric accents (strong/medium/weak beats). Omitted → uniform default gain.
function sequence(notes, step = 0.42, dur = 0.46, velocities) {
  dispatch((p) => p.sequence(notes, step, dur, velocities), (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    freqList(notes).forEach((f, i) => tone(f, t0 + i * step, dur, velocities ? 0.32 * velocities[i] : 0.25));
  }, evenSecs(notes.length, step, dur));
}

// Play notes with per-note durations (in beats; 1 = crotchet) rather than a
// fixed step — needed for genuine rhythm patterns (mixed note values), as
// opposed to sequence()'s isochronous pulse. A `null` entry in notes is a
// rest: silent, but still advances the clock by its duration.
function sequenceRhythm(notes, durations, beatSec = 0.5, velocities) {
  dispatch((p) => p.sequenceRhythm(notes, durations, beatSec, velocities), (c) => {
    let t = c.currentTime + START_LEAD_SEC;
    notes.forEach((n, i) => {
      const noteDur = (durations[i] || 1) * beatSec;
      if (n !== null) tone(freqList([n])[0], t, noteDur * 0.88, velocities ? 0.32 * velocities[i] : 0.25);
      t += noteDur;
    });
  }, notes.reduce((beats, _, i) => beats + (durations[i] || 1), 0) * beatSec);
}

// A key pressed on the on-screen piano: sounds like note(), over whatever is
// playing.
function key(n, dur = 0.6) {
  note(n, dur, { over: true });
}

function chord(notes, dur = 1.1) {
  dispatch((p) => p.chord(notes, dur), (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    freqList(notes).forEach((f) => tone(f, t0, dur, 0.18));
  }, dur);
}

// Overlapping groups of notes in one sound: each event is { at, beats, notes },
// timed in beats from the start, so a melody and its chords stay together.
// An optional `vel` (0-1) sets the event's loudness, and an optional `sound`
// (0-1) the fraction of its length that sounds (default 0.88), so a rendered
// performance can carry dynamics and articulation.
function events(list, beatSec = 0.5) {
  dispatch((p) => p.events(list, beatSec), (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    list.forEach((e) => {
      const gain = e.vel != null ? 0.32 * e.vel : (e.notes.length > 1 ? 0.18 : 0.25);
      const sound = e.sound != null ? e.sound : 0.88;
      freqList(e.notes).forEach((f) => tone(f, t0 + e.at * beatSec, e.beats * beatSec * sound, gain));
    });
  }, Math.max(0, ...list.map((e) => e.at + e.beats)) * beatSec);
}

// freqSequence and freqChord use raw frequencies for physics demos (harmonic
// series, monochord) where exact Hz matters more than timbre — keep synthesis.
function freqSequence(freqs, step = 0.5, dur = 0.5) {
  dispatch(null, (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    freqs.forEach((f, i) => tone(f, t0 + i * step, dur));
  }, evenSecs(freqs.length, step, dur));
}

function freqChord(freqs, dur = 1.4) {
  dispatch(null, (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    freqs.forEach((f) => tone(f, t0, dur, 0.16));
  }, dur);
}

// Play two note sequences back-to-back with a one-beat gap between them.
function sequencePair(notes1, notes2, step = 0.42, dur = 0.46) {
  dispatch((p) => p.sequencePair(notes1, notes2, step, dur), (c) => {
    const t0 = c.currentTime + START_LEAD_SEC;
    const gap = notes1.length * step + step;
    freqList(notes1).forEach((f, i) => tone(f, t0 + i * step, dur));
    freqList(notes2).forEach((f, i) => tone(f, t0 + gap + i * step, dur));
  }, evenSecs(notes1.length + 1 + notes2.length, step, dur));
}

// Play at a specific volume level (aural dynamics tasks). Per-note gain, so a
// concurrent sound's volume is never corrupted by mutating the shared master.
function sequenceAt(notes, gain, step = 0.42, dur = 0.46) {
  dispatch((p) => p.sequenceAt(notes, gain, step, dur), (c) => {
    const g = Math.max(0, Math.min(1, gain));
    const t0 = c.currentTime + START_LEAD_SEC;
    freqList(notes).forEach((f, i) => tone(f, t0 + i * step, dur, g));
  }, evenSecs(notes.length, step, dur));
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
// for the piano to load, and is dropped by cancel() and by the next sound, so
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

// Stops what is sounding, queued on the audio clock, waiting for the piano or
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
  pendingSound = null;
  const waiters = readyWaiters;
  readyWaiters = [];
  waiters.forEach((resolve) => resolve(false));
  const p = audioPiano;
  if (p && p.cancel) { try { p.cancel(); } catch { /* ok */ } }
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
  note, key, sequence, sequenceRhythm, sequencePair, sequenceAt, chord, events, freqSequence, freqChord,
  after, cancel, isPlaying, onPlayingChange, onCut, setEnabled, isEnabled, ensure, unlock, isAvailable, ready, onLoadingChange, onSound, onEnabledChange,
};

export default api;
