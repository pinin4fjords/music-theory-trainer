// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/app/piano.js - the piano a learner can open at any time.
 *
 * A floating button opens an 88-key piano along the bottom of the window, which stays
 * open from screen to screen until it is closed. Its keys sound, and a screen that
 * takes notes can listen to them. A screen where it would be help that isn't allowed,
 * such as an exam, puts it away.
 *
 * Default export: a factory, `{ create({ doc }) }`, whose result is ctx.piano:
 *   putAway()                        -> a function that brings it back
 *   listen({ hint, play, range? })   calls play(midi) for each key, shows `hint` above
 *                                    them and brings `range` into view -> a stop function.
 *                                    The latest to listen is heard, then the one before it
 */
import audio from "../../audio.js";
import C from "../components.js";
import keyboardWidget from "../keyboard.js";

const LOWEST = 21, HIGHEST = 108;
// As much as an upright phone has room for, at a size a finger can hit.
const MIDDLE = { from: 60, to: 72 };
const OCTAVE_KEYS = 12;

function create({ doc }) {
  const region = doc.getElementById("piano");
  const opener = region.querySelector(".piano-open");
  const dock = region.querySelector(".piano-dock");
  const hintEl = region.querySelector(".piano-dock-hint");
  const closer = region.querySelector(".piano-close");
  const holds = new Set();
  const listeners = [];
  let keyboard = null;

  const listener = () => listeners[listeners.length - 1];

  function paint() {
    region.hidden = holds.size > 0;
    hintEl.hidden = !listener();
    hintEl.textContent = listener() ? listener().hint : "";
  }

  function build() {
    keyboard = keyboardWidget.create({
      from: LOWEST, to: HIGHEST, sound: true, label: "Piano",
      onPress: (midi) => { if (listener()) listener().play(midi); },
    });
    dock.appendChild(keyboard.el);
  }

  function showRange() {
    const { from, to } = (listener() && listener().range) || MIDDLE;
    if (keyboard) keyboard.centreOn(from, to);
  }

  function setOpen(open) {
    opener.hidden = open;
    dock.hidden = !open;
    C.focus(open ? closer : opener, { preventScroll: true });
  }

  function moveOctave(way) {
    const keys = keyboard.keys();
    keyboard.el.scrollLeft += way * (keys[OCTAVE_KEYS].offsetLeft - keys[0].offsetLeft);
  }

  opener.addEventListener("click", () => {
    if (!keyboard) build();
    setOpen(true);
    showRange();
    if (!audio.isEnabled()) C.offerSound(dock);
  });
  closer.addEventListener("click", () => setOpen(false));
  region.querySelector(".piano-lower").addEventListener("click", () => moveOctave(-1));
  region.querySelector(".piano-higher").addEventListener("click", () => moveOctave(1));
  C.trackHeight(dock, doc.documentElement, "--piano-h");
  paint();

  return {
    putAway() {
      const hold = {};
      holds.add(hold);
      paint();
      return () => { holds.delete(hold); paint(); };
    },
    listen(next) {
      listeners.push(next);
      paint();
      showRange();
      return () => {
        const at = listeners.indexOf(next);
        if (at >= 0) listeners.splice(at, 1);
        paint();
      };
    },
  };
}

const api = { create };

export default api;
