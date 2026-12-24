/* ui/quiz/piano-capture.js - piano input for answer modes.
 *
 * A task's piano is the connected MIDI keyboard when there is one, otherwise
 * an on-screen keyboard. capturePiano records one timed take from it.
 *
 * Default export: the module's API object.
 */
import keyboardWidget from "../keyboard.js";

function connectedPiano(ctx) {
  const midi = ctx && ctx.midi;
  return midi && midi.isConnected() && midi.inputs().length ? midi : null;
}

// The piano a task listens to: the connected MIDI keyboard, or else an
// on-screen keyboard that pops up in `host` the first time source() is
// called. Place `host` where the keyboard should appear. `range` may be a
// function, read each time the on-screen keyboard is built. point(midi) marks a
// key on that keyboard and scrolls to it; reset() takes the keyboard down so
// the next source() builds it afresh.
function pianoInput(ctx, C, range) {
  const midi = connectedPiano(ctx);
  const host = C.el(`<div class="piano-kb-host"></div>`);
  if (midi) return { host, onScreen: false, source: () => midi, point() {}, reset() {} };
  let keyboard = null;
  return {
    host,
    onScreen: true,
    source() {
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

// At least two octaves, from the C at or below the lowest note to a C at
// or above the highest, so the keyboard begins and ends on white keys.
function keyboardRange(midis) {
  const from = 12 * Math.floor(Math.min.apply(null, midis) / 12);
  const to = Math.max(from + 24, 12 * Math.ceil(Math.max.apply(null, midis) / 12));
  return { from, to };
}

// Record a take from the piano. Recording starts after `delayMs` (the prompt
// plays first, as with the mic) and ends `quietMs()` after the last
// note-on, `maxMs` after the first, or `maxWaitMs` with none. Returns { cancel, finish }: finish ends the
// take early and reports it.
function capturePiano(piano, opts) {
  let stopRecord = null, unsubscribe = null, quietTimer = null, maxTimer = null, count = 0, done = false;
  const startTimer = globalThis.setTimeout(function () {
    stopRecord = piano.record();
    unsubscribe = piano.subscribe(function (e) {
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
    maxTimer = globalThis.setTimeout(finish, opts.maxWaitMs);
    if (opts.onStart) opts.onStart();
  }, opts.delayMs || 0);
  function cleanup() {
    done = true;
    clearTimeout(startTimer); clearTimeout(quietTimer); clearTimeout(maxTimer);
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

const api = { connectedPiano, pianoInput, keyboardRange, capturePiano };

export default api;
