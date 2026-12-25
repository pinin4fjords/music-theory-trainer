/* ui/quiz/takes.js - shared plumbing for timed takes in answer modes.
 *
 * Waiting for the piano sound to load, cancelling playback, watching for sound
 * that would spoil a microphone take, explaining microphone failures, and the
 * microphone take lifecycle (micTake) shared by the sung and clapped modes.
 *
 * Default export: the module's API object.
 */
import audioInput from "../../audio-input.js";
import C from "../components.js";
import pianoCapture from "./piano-capture.js";

const { connectedPiano } = pianoCapture;

// Why getUserMedia failed, keyed on the DOM exception name: "blocked",
// "missing" or "other".
function micErrorKind(err) {
  const name = err && err.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "blocked";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "missing";
  return "other";
}

// A recovery-oriented message for a getUserMedia failure, so the user is told
// what to actually do. `otherwise` ends it: what they can do without one.
const MIC_ERROR_TEXT = {
  blocked: "Microphone blocked. Allow mic access for this site in your browser settings and try again",
  missing: "No microphone found. Connect one",
  other: "Could not access the microphone. Try again",
};
function micErrorMessage(err, otherwise = ", or answer below") {
  return `${MIC_ERROR_TEXT[micErrorKind(err)]}${otherwise}.`;
}

// The microphone can't tell the learner from sound in the room, so a take
// that overlapped app playback or (for singing) a piano note is not scored.
const BLEED_TEXT = {
  playback: "The app played sound while the mic was listening, so this take can't be scored. Try again and let the mic hear only you.",
  piano: "The piano sounded while the mic was listening, so this take can't be scored as singing. Find the notes first, then sing without playing.",
};

const CUT_TEXT = "The music was stopped before the end. Start again when you're ready.";

// Calls onBleed("playback" | "piano") whenever the app starts a sound or,
// with watchPiano, a connected MIDI piano plays a note. Returns a stop
// function.
function watchBleed(ctx, watchPiano, onBleed) {
  const stops = [];
  if (ctx.audio && ctx.audio.onSound) stops.push(ctx.audio.onSound(function () { onBleed("playback"); }));
  const midi = watchPiano && connectedPiano(ctx);
  if (midi) stops.push(midi.subscribe(function (e) { if (e.type === "noteon") onBleed("piano"); }));
  return function () { stops.forEach(function (stop) { stop(); }); };
}

// Best-effort: a stale audio graph that can't be cancelled cleanly during
// rapid replays or view switches must not stop the next sound.
function silence(ctx) {
  if (ctx.audio && ctx.audio.cancel) { try { ctx.audio.cancel(); } catch { /* ok */ } }
}

// Timed tasks open their response window a fixed time after the prompt
// starts, so they must not start it while the piano is still loading.
// Resolves false if the wait is cancelled (other sound was asked for, or the
// view went away).
async function soundReady(ctx, statusEl) {
  if (!ctx.audio || !ctx.audio.ready) return true;
  statusEl.textContent = "Loading piano sound…";
  const loaded = await ctx.audio.ready();
  if (!loaded) statusEl.textContent = "";
  return loaded;
}

// The microphone side of one sung or clapped take: the timers, bleed watch
// and detector it holds open, and the lock on the question's replay buttons
// and the mode's piano button (`pianoButton`) while it runs. The mode resets
// `finished` to start a new take. onStop runs once the take's devices are
// closed, before the controls unlock.
function micTake(lockPlayback, onStop) {
  const take = {
    finished: false,
    turn: 0, // changes at each start and teardown, so a wait can tell it was overtaken
    pianoButton: null,
    openTimer: null,
    maxTimer: null,
    stopBleedWatch: null,
    stopCutWatch: null,
    stopDetector: null,
  };

  // Locks the question's replay buttons alone, for a take on the piano.
  take.lockReplays = function (locked) { if (lockPlayback) lockPlayback(locked); };

  take.lock = function (locked) {
    take.lockReplays(locked);
    if (take.pianoButton) take.pianoButton.disabled = locked;
  };

  // Plays the take's music with play(), and returns what that returns. If the
  // music is stopped before musicOver(), onCut(why) runs instead of the take
  // going on to mark an answer to music that was not heard.
  take.playMusic = function (ctx, play, onCut) {
    take.musicOver();
    const played = play();
    take.stopCutWatch = ctx.audio.onCut(function () {
      take.musicOver();
      onCut(CUT_TEXT);
    });
    return played;
  };
  take.musicOver = function () {
    if (take.stopCutWatch) { take.stopCutWatch(); take.stopCutWatch = null; }
  };

  take.stop = function () {
    take.musicOver();
    if (take.openTimer) { clearTimeout(take.openTimer); take.openTimer = null; }
    if (take.maxTimer) { clearTimeout(take.maxTimer); take.maxTimer = null; }
    if (take.stopBleedWatch) { take.stopBleedWatch(); take.stopBleedWatch = null; }
    if (take.stopDetector) { try { take.stopDetector(); } catch { /* ok */ } take.stopDetector = null; }
    if (onStop) onStop();
    take.lock(false);
  };

  // Ends the take; false if it had already ended.
  take.end = function () {
    if (take.finished) return false;
    take.finished = true;
    take.stop();
    return true;
  };

  take.teardown = function () {
    take.finished = true;
    take.turn++;
    take.stop();
  };

  // Resolves true, with other sound silenced, when a take may go on to play
  // its music: sound is on, the piano has loaded, the microphone works, and neither
  // another start nor a teardown came first. Where the take itself cannot go
  // on, reset() puts its controls back. A caller that counts playings takes
  // opts.onMicError, and for it the microphone is opened first, so a failure
  // costs no playing.
  take.ready = async function (ctx, statusEl, reset, opts) {
    const turn = ++take.turn;
    if (!ctx.audio.isEnabled()) {
      reset();
      C.offerSound(statusEl.parentElement, { needed: true });
      return false;
    }
    const loaded = await soundReady(ctx, statusEl);
    if (take.turn !== turn) return false;
    const probing = loaded && opts && opts.onMicError;
    const err = probing ? await audioInput.probe() : null;
    if (take.turn !== turn) return false;
    if (!loaded || err) {
      reset();
      if (err) reportMicError(opts, statusEl, err);
      return false;
    }
    silence(ctx);
    return true;
  };

  // Opens the mic with start(), which resolves to the detector's stop
  // function. Resolves true once listening, or false if the take ended
  // meanwhile or access failed (onError(err) runs after the unlock, unless the
  // question has gone).
  take.listen = async function (start, onError) {
    const { turn } = take;
    try {
      const stopTake = await start();
      if (take.turn !== turn) { stopTake(); return false; }
      take.stopDetector = stopTake;
      return true;
    } catch (err) {
      if (take.turn !== turn) return false;
      take.lock(false);
      onError(err);
      return false;
    }
  };

  return take;
}

// How long a pause ends a take that is still missing notes or claps, when the
// performer may be finding the next one.
const UNFINISHED_SILENCE_MS = 5000;

// Ends a take under way, for a performer who would rather not wait, and moves
// to its result, resultOf(). Hidden until there is a take to end.
function finishButton(C, finish, resultOf) {
  const btn = C.button("✓ I've finished", function () {
    finish();
    const shown = resultOf();
    if (shown.isConnected && !shown.hidden) C.focus(shown);
  }, { className: "ghost take-done" });
  btn.hidden = true;
  return btn;
}

// A take not yet scored leaves its result and buttons behind. A new take clears
// them, so that they cannot score the old one.
function clearResult(panel, resultEl) {
  resultEl.hidden = true;
  panel.querySelectorAll(".seq-btn-row").forEach(function (row) { row.remove(); });
}

// Ends what an answered question's take panel offers: its music, its buttons
// and any message about a take under way or its sound. Results stay.
function closePanel(ctx, panel) {
  silence(ctx);
  panel.querySelectorAll(".sound-off-note").forEach(function (note) { note.remove(); });
  panel.querySelectorAll(".mic-start-btn").forEach(function (b) { b.remove(); });
  panel.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
  panel.querySelectorAll(".mic-status").forEach(function (el) { el.textContent = ""; });
}

// Whether a mode must do without the microphone: the browser has none, or
// opts.noMic says it is not to be used.
function micOff(opts) {
  return !audioInput.isAvailable() || !!(opts && opts.noMic);
}

// Reports a microphone failure to opts.onMicError(err) where the caller
// takes it, otherwise as a message in statusEl, followed by
// opts.afterMicError().
function reportMicError(opts, statusEl, err) {
  const { onMicError, afterMicError } = opts || {};
  if (onMicError) onMicError(err);
  else {
    statusEl.textContent = micErrorMessage(err);
    if (afterMicError) afterMicError();
  }
}

// Plays q.audio, whose music lasts `musicMs`, and returns how long a take must
// wait for it to end. The exam simulation's q.audio returns { leadMs, silent }:
// what holds its music back, and whether no playing was left to sound.
function playMusic(q, musicMs) {
  try {
    const { leadMs = 0, silent = false } = q.audio() || {};
    return silent ? 0 : musicMs + leadMs;
  } catch {
    return musicMs;
  }
}

// What a performed answer reports: the answer when it passed, otherwise the
// other self-report choice.
function verdict(q, pass) {
  return pass ? q.answer : q.choices.find(function (c) { return c !== q.answer; });
}

// Under exam conditions a take is not shown or retried: it is recorded as it
// stands.
function recordQuietly(resultEl, startBtn, report) {
  resultEl.innerHTML = `<p class="seq-score">Take recorded.</p>`;
  resultEl.hidden = false;
  if (startBtn) startBtn.disabled = true;
  report();
}

const api = { micErrorKind, micErrorMessage, BLEED_TEXT, watchBleed, silence, micTake, UNFINISHED_SILENCE_MS, finishButton, clearResult, closePanel, micOff, reportMicError, playMusic, verdict, recordQuietly };

export default api;
