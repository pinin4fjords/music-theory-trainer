// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* keyboard.js - the on-screen piano keyboard.
 *
 * One row of <button> keys, so every key is focusable and plays with
 * Enter/Space as well as touch or mouse.
 *
 * A finger on a key plays it and never moves the piano. When the keys don't all fit, a strip
 * above them shows the whole piano with the part in view framed: drag it, tap it, or press the
 * arrow at either end to move an octave.
 *
 * source() turns the keyboard into a note source with the same interface as a
 * connected MIDI keyboard (midi-input.js: subscribe, record, held), so a task
 * written for a MIDI piano takes on-screen presses unchanged.
 *
 * Default export: the module's API object.
 *   create({ from?, to?, label?, sound?, onPress?, onTap? })
 *     -> { el, nav, keys(), highlight(midis), centreOn(from, to?), source() }
 * `nav` is the strip and its arrows, which a caller may move to a place of its own.
 * `from`/`to` are MIDI numbers (default C4 to C6); `sound` plays each key.
 * onPress(midi) runs as a key goes down. onTap(midi) runs as it comes up, unless the finger
 * has slid away or gone on to scroll the page, so use it for anything a press changes.
 */
import music from "../music.js";
import audio from "../audio.js";
import midiInput from "../midi-input.js";
import editorParts from "../editor-parts.js";
import C from "./components.js";

const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
const VELOCITY = 80;
const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;
const OCTAVE = 12;
// Half a white key. A finger that slides further was not tapping.
const TAP_SLIDE_PX = 22;

function nowMs() {
  return (globalThis.performance && globalThis.performance.now) ? globalThis.performance.now() : Date.now();
}

function noteName(midi) {
  return music.midiToName(midi);
}

const isBlack = (midi) => BLACK_PCS.has(midi % OCTAVE);

// A small picture of the keys, as wide as whatever holds it.
function pictureOf(from, to) {
  let whites = 0, lines = "", blacks = "";
  for (let midi = from; midi <= to; midi++) {
    if (isBlack(midi)) blacks += `M${whites - 0.3} 0h.6v6h-.6z`;
    else lines += `M${++whites} 0v10`;
  }
  return `<svg viewBox="0 0 ${whites} 10" preserveAspectRatio="none" aria-hidden="true"><path class="kb-strip-lines" d="${lines}"/><path class="kb-strip-blacks" d="${blacks}"/></svg>`;
}

// The strip and arrows that move `row`, shown only while some of its keys are out of view.
function createNav(row, { from, to }) {
  const nav = /** @type {HTMLElement} */ (C.el(`<div class="kb-nav" hidden>
    <button type="button" class="icon-btn kb-lower" aria-label="Lower notes" title="Lower notes">‹</button>
    <div class="kb-strip" title="Drag to move along the piano"><div class="kb-strip-keys">${pictureOf(from, to)}<div class="kb-strip-view"></div></div></div>
    <button type="button" class="icon-btn kb-higher" aria-label="Higher notes" title="Higher notes">›</button>
  </div>`));
  const strip = nav.querySelector(".kb-strip");
  const view = /** @type {HTMLElement} */ (nav.querySelector(".kb-strip-view"));

  // The part of the piano in view, as fractions of the whole.
  const inView = () => ({ start: row.scrollLeft / row.scrollWidth, width: row.clientWidth / row.scrollWidth });

  function showView() {
    const { start, width } = inView();
    view.style.left = `${100 * start}%`;
    view.style.width = `${100 * width}%`;
  }

  function moveOctave(way) {
    const keys = /** @type {HTMLCollectionOf<HTMLElement>} */ (row.children);
    row.scrollLeft += way * (keys[OCTAVE].offsetLeft - keys[0].offsetLeft);
  }
  nav.querySelector(".kb-lower").addEventListener("click", () => moveOctave(-1));
  nav.querySelector(".kb-higher").addEventListener("click", () => moveOctave(1));

  // Where along the piano the pointer is, from 0 to 1.
  const along = (e) => {
    const box = strip.getBoundingClientRect();
    return (e.clientX - box.left) / box.width;
  };
  let grip = null; // how far into the frame it is held, while it is
  strip.addEventListener("pointerdown", (/** @type {PointerEvent} */ e) => {
    if (e.button) return;
    strip.setPointerCapture(e.pointerId);
    const { start, width } = inView();
    const into = along(e) - start;
    grip = into >= 0 && into <= width ? into : width / 2;
    drag(e);
  });
  function drag(e) { if (grip !== null) row.scrollLeft = (along(e) - grip) * row.scrollWidth; }
  strip.addEventListener("pointermove", drag);
  strip.addEventListener("lostpointercapture", () => { grip = null; });

  row.addEventListener("scroll", showView, { passive: true });
  editorParts.onRoomChange(row, () => {
    nav.hidden = row.scrollWidth <= row.clientWidth;
    showView();
  });
  return nav;
}

function create(options) {
  const opts = options || {};
  const from = opts.from != null ? opts.from : 60;
  const to = opts.to != null ? opts.to : 84;

  const el = document.createElement("div");
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", opts.label || "Piano keyboard");
  const row = document.createElement("div");
  row.className = "kb";
  const nav = createNav(row, { from, to });
  el.append(nav, row);

  let port = null;
  let src = null;
  const pointerKeys = new Map();

  function send(status, midi) {
    if (port && port.onmidimessage) {
      port.onmidimessage({ data: [status, midi, status === NOTE_ON ? VELOCITY : 0], timeStamp: nowMs() });
    }
  }

  function press(midi) {
    if (opts.sound) audio.key(midi);
    send(NOTE_ON, midi);
    if (opts.onPress) opts.onPress(midi);
  }

  function release(midi) { send(NOTE_OFF, midi); }

  for (let midi = from; midi <= to; midi++) {
    const key = document.createElement("button");
    key.type = "button";
    key.className = "kb-key" + (isBlack(midi) ? " black" : "");
    key.dataset.midi = String(midi);
    key.setAttribute("aria-label", noteName(midi));
    // Pointer presses act on pointerdown, so a tapped rhythm is timed from
    // the touch rather than the release; the click that follows is ignored.
    key.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      if (key.setPointerCapture) { try { key.setPointerCapture(e.pointerId); } catch { /* ok */ } }
      pointerKeys.set(e.pointerId, { midi, x: e.clientX });
      press(midi);
    });
    key.addEventListener("click", (e) => {
      if (e.detail !== 0) return;
      press(midi);
      release(midi);
      if (opts.onTap) opts.onTap(midi);
    });
    row.appendChild(key);
  }

  function lift(e) {
    if (!pointerKeys.has(e.pointerId)) return;
    const { midi, x } = pointerKeys.get(e.pointerId);
    pointerKeys.delete(e.pointerId);
    release(midi);
    if (opts.onTap && e.type === "pointerup" && Math.abs(e.clientX - x) <= TAP_SLIDE_PX) opts.onTap(midi);
  }
  row.addEventListener("pointerup", lift);
  row.addEventListener("pointercancel", lift);

  /** @returns {HTMLElement[]} */
  function keys() { return /** @type {HTMLElement[]} */ ([...row.querySelectorAll(".kb-key")]); }

  function highlight(midis) {
    const on = new Set(midis);
    keys().forEach((k) => {
      const active = on.has(+k.dataset.midi);
      k.classList.toggle("active", active);
      k.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  // Shades the keys between two notes, or none if either is null.
  function span(a, b) {
    keys().forEach((k) => {
      const midi = +k.dataset.midi;
      k.classList.toggle("iv-span", a !== null && b !== null && (midi - a) * (midi - b) < 0);
    });
  }

  // Writes on the keys listed, as [midi, text] pairs, and clears the rest.
  function mark(pairs) {
    const texts = new Map(pairs);
    keys().forEach((k) => {
      const text = texts.get(+k.dataset.midi);
      if (text === undefined) delete k.dataset.mark; else k.dataset.mark = text;
    });
  }

  // Scrolls the keys from `from` to `to` to the middle.
  function centreOn(from, to = from) {
    const at = (midi) => keys().find((k) => +k.dataset.midi === midi).getBoundingClientRect();
    row.scrollLeft += (at(from).left + at(to).right) / 2 - (row.getBoundingClientRect().left + row.clientWidth / 2);
  }

  function source() {
    if (src) return src;
    port = { id: "on-screen", name: "On-screen piano", onmidimessage: null };
    const access = { inputs: new Map([[port.id, port]]), onstatechange: null };
    src = midiInput.create({ navigator: { requestMIDIAccess: () => access }, now: nowMs });
    src.connect();
    return src;
  }

  return { el, nav, keys, highlight, span, mark, centreOn, source };
}

const api = { create };

export default api;
