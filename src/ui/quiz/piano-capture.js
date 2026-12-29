// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/piano-capture.js - piano input for answer modes, the Playground and explainers.
 *
 * A task's piano is the connected MIDI keyboard when there is one, otherwise
 * an on-screen keyboard. A keyboard may connect or go at any time, so ask for it when it is
 * needed rather than when a screen is drawn. capturePiano records one timed take;
 * followPiano hands a screen whatever is played on a connected keyboard while it is open,
 * and on the floating piano (ui/app/piano.js) if the screen takes notes from it.
 *
 * Default export: the module's API object.
 */
import keyboardWidget from "../keyboard.js";
import answerModes from "./answer-modes.js";

// Notes struck within this window are one chord.
const CHORD_WINDOW_MS = 60;

function connectedPiano(ctx) {
  const midi = ctx && ctx.midi;
  return midi && midi.isConnected() && midi.inputs().length ? midi : null;
}

// The piano a task listens to: the connected MIDI keyboard, or else an
// on-screen keyboard that pops up in `host` the first time source() is
// called without one. Place `host` where the keyboard should appear. `range` may be a
// function, read each time the on-screen keyboard is built. point(midi) marks a
// key on that keyboard and scrolls to it; reset() takes the keyboard down so
// the next source() builds it afresh. onSwitch(fn) calls fn when a keyboard connects or
// goes, and returns a stop function.
function pianoInput(ctx, C, range) {
  const host = C.el(`<div class="piano-kb-host"></div>`);
  let keyboard = null;
  return {
    host,
    get onScreen() { return !connectedPiano(ctx); },
    onSwitch(fn) {
      let was = connectedPiano(ctx);
      return ctx.midi ? ctx.midi.subscribe(function (e) {
        const now = connectedPiano(ctx);
        if (e.type !== "inputs" || now === was) return;
        was = now;
        fn();
      }) : function () {};
    },
    source() {
      const midi = connectedPiano(ctx);
      if (midi) {
        this.reset();
        return midi;
      }
      if (!keyboard) {
        const { from, to } = typeof range === "function" ? range() : range;
        keyboard = keyboardWidget.create({ from, to, sound: true, label: "On-screen piano" });
        host.appendChild(keyboard.el);
      }
      return keyboard.source();
    },
    point(midi) {
      if (!keyboard) return;
      keyboard.highlight([midi]);
      const key = keyboard.keys().find((k) => +k.dataset.midi === midi);
      if (key) keyboard.el.scrollLeft = key.offsetLeft - (keyboard.el.clientWidth - key.offsetWidth) / 2;
    },
    reset() {
      if (keyboard) keyboard.el.remove();
      keyboard = null;
    },
  };
}

// Calls play(struck, held) with the keys struck together on a connected keyboard and all
// those then down, while `host` is on the page and not behind a dialog. A line saying
// `text` is added to `host`, shown while a keyboard is connected.
// `floating` is what the floating piano's listen() takes, for a screen that takes notes from
// it too. Returns a stop function.
function followPiano(ctx, C, { host, text, play, floating = null }) {
  const hint = host.appendChild(C.el(`<p class="muted piano-hint">🎹 ${text}</p>`));
  let struck = [];
  let timer = null;
  const stopFloating = floating ? ctx.piano.listen(floating) : () => {};
  function connection() { hint.hidden = !connectedPiano(ctx); }
  connection();
  const unsubscribe = ctx.midi ? ctx.midi.subscribe(function (e) {
    if (e.type === "inputs") connection();
    if (e.type !== "noteon" || !answerModes.reachable(host)) return;
    struck.push(e.midi);
    if (timer) return;
    timer = globalThis.setTimeout(function () {
      timer = null;
      const notes = struck;
      struck = [];
      play(notes, notes.concat(ctx.midi.held()));
    }, CHORD_WINDOW_MS);
  }) : function () {};
  return function () {
    clearTimeout(timer);
    unsubscribe();
    stopFloating();
  };
}

// At least two octaves, from the C at or below the lowest note to a C at
// or above the highest, so the keyboard begins and ends on white keys.
function keyboardRange(midis) {
  const from = 12 * Math.floor(Math.min.apply(null, midis) / 12);
  const to = Math.max(from + 24, 12 * Math.ceil(Math.max.apply(null, midis) / 12));
  return { from, to };
}

const SWITCHED_TEXT = "The piano was connected or disconnected during your take. Start again when you're ready.";

// Record a take from a pianoInput. Recording starts after `delayMs` (the prompt
// plays first, as with the mic) and ends `quietMs()` after the last
// note-on, `maxMs` after the first, or `maxWaitMs` with none. A keyboard connected or
// lost before the first note changes what is listened to; after it, the take is dropped and
// `onLost(why)` called. Returns { cancel, finish }: finish ends the
// take early and reports it.
function capturePiano(piano, opts) {
  let source = piano.source();
  let stopRecord = null, unsubscribe = null, quietTimer = null, maxTimer = null, count = 0, done = false;
  const stopWatching = piano.onSwitch(function () {
    if (count) {
      cancel();
      opts.onLost(SWITCHED_TEXT);
      return;
    }
    source = piano.source();
    if (!stopRecord) return;
    unsubscribe();
    stopRecord();
    listen();
  });
  const startTimer = globalThis.setTimeout(function () {
    listen();
    maxTimer = globalThis.setTimeout(finish, opts.maxWaitMs);
    if (opts.onStart) opts.onStart();
  }, opts.delayMs || 0);
  function listen() {
    stopRecord = source.record();
    unsubscribe = source.subscribe(function (e) {
      if (e.type !== "noteon") return;
      count++;
      if (count === 1) {
        clearTimeout(maxTimer);
        maxTimer = globalThis.setTimeout(finish, opts.maxMs);
      }
      if (opts.onNote) opts.onNote(e, count);
      clearTimeout(quietTimer);
      quietTimer = globalThis.setTimeout(finish, opts.quietMs());
    });
  }
  function cleanup() {
    done = true;
    clearTimeout(startTimer); clearTimeout(quietTimer); clearTimeout(maxTimer);
    stopWatching();
    if (unsubscribe) unsubscribe();
  }
  function finish() {
    if (done || !stopRecord) return;
    cleanup();
    opts.onDone(stopRecord());
  }
  function cancel() {
    if (done) return;
    cleanup();
    if (stopRecord) stopRecord();
  }
  return { cancel, finish };
}

const api = { connectedPiano, pianoInput, followPiano, keyboardRange, capturePiano };

export default api;
