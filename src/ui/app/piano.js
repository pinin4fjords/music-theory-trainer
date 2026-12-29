// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/app/piano.js - the piano a learner can open at any time.
 *
 * A floating button opens an 88-key piano along the bottom of the window, which stays
 * open from screen to screen until it is closed. Its keys sound, and a screen that
 * takes notes can listen to them. It is away on the routes in AWAY, and while any
 * screen has put it away.
 *
 * Default export: a factory, `{ create({ doc }) }`, whose result is ctx.piano:
 *   showRoute(name)                  brings it out or puts it away for a route
 *   putAway()                        -> a function that brings it back
 *   listen({ hint, range, play })    calls play(midi) for each key, shows `hint` above
 *                                    them and brings `range` into view -> a stop function
 */
import audio from "../../audio.js";
import C from "../components.js";
import keyboardWidget from "../keyboard.js";

// An exam allows no piano, and help at placement would set the wrong grade.
const AWAY = new Set(["mock", "aural-test", "placement"]);
const LOWEST = 21, HIGHEST = 108;
const MIDDLE = { from: 60, to: 84 };
const OCTAVE_KEYS = 12;

function create({ doc }) {
  const region = doc.getElementById("piano");
  const opener = region.querySelector(".piano-open");
  const dock = region.querySelector(".piano-dock");
  const hintEl = region.querySelector(".piano-dock-hint");
  const closer = region.querySelector(".piano-close");
  const holds = new Set();
  let routeAllows = false;
  let isOpen = false;
  let listener = null;
  let keyboard = null;

  function paint() {
    region.hidden = !routeAllows || holds.size > 0;
    opener.hidden = isOpen;
    dock.hidden = !isOpen;
    hintEl.hidden = !listener;
    hintEl.textContent = listener ? listener.hint : "";
  }

  function build() {
    keyboard = keyboardWidget.create({
      from: LOWEST, to: HIGHEST, sound: true, label: "Piano",
      onPress: (midi) => { if (listener) listener.play(midi); },
    });
    dock.appendChild(keyboard.el);
  }

  function centreOn({ from, to }) {
    if (!keyboard || region.hidden || dock.hidden) return;
    const { el } = keyboard;
    const keys = keyboard.keys();
    const left = keys[from - LOWEST].getBoundingClientRect().left;
    const right = keys[to - LOWEST].getBoundingClientRect().right;
    el.scrollLeft += (left + right) / 2 - (el.getBoundingClientRect().left + el.clientWidth / 2);
  }

  function moveOctave(way) {
    const [low, high] = [keyboard.keys()[0], keyboard.keys()[OCTAVE_KEYS]];
    keyboard.el.scrollLeft += way * (high.getBoundingClientRect().left - low.getBoundingClientRect().left);
  }

  opener.addEventListener("click", () => {
    if (!keyboard) build();
    isOpen = true;
    paint();
    centreOn(listener ? listener.range : MIDDLE);
    if (!audio.isEnabled()) C.offerSound(dock);
    C.focus(closer, { preventScroll: true });
  });
  closer.addEventListener("click", () => {
    isOpen = false;
    paint();
    C.focus(opener, { preventScroll: true });
  });
  region.querySelector(".piano-lower").addEventListener("click", () => moveOctave(-1));
  region.querySelector(".piano-higher").addEventListener("click", () => moveOctave(1));
  C.trackHeight(dock, doc.documentElement, "--piano-h");

  return {
    showRoute(name) {
      routeAllows = !AWAY.has(name);
      paint();
    },
    putAway() {
      const hold = {};
      holds.add(hold);
      paint();
      return () => { holds.delete(hold); paint(); };
    },
    listen(next) {
      listener = next;
      paint();
      centreOn(next.range);
      return () => {
        if (listener !== next) return;
        listener = null;
        paint();
      };
    },
  };
}

const api = { create };

export default api;
