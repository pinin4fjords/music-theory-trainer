// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/line-help.js - practice help for following one line of several.
 *
 * A question whose answer is one line of a texture carries `line`: { which,
 * hear(balance) } (see content/aural/generators/pitch.js). The help plays the
 * whole texture evenly, that line louder than the rest, or that line alone. It
 * belongs to practice: the exam simulation never shows it.
 *
 * Default export: the module's API object.
 *   buttons(C, line, play) -> its play buttons; play(balance) makes the sound
 *   panel(C, line, play)   -> { el, buttons, settle() }: the folded help for a
 *        question not yet answered, whose advice settle() drops
 */
import music from "../../music.js";

const CHOICES = [
  { balance: "even", label: () => "All lines, evenly" },
  { balance: "louder", label: (which) => `${which} line louder` },
  { balance: "alone", label: (which) => `${which} line alone` },
];

function buttons(C, { which }, play) {
  const name = music.capitalise(which);
  return CHOICES.map(({ balance, label }) => C.playButton(label(name), () => play(balance)));
}

function panel(C, line, play) {
  const el = C.el(`<details class="line-help"><summary>Can't pick out the ${line.which} line?</summary>
      <div class="line-help-advice text-small"><p>Compare these, then try again with every line sounding evenly.</p>
      <p class="muted">This help is for practice only. If you hear your line louder or alone before you answer, a right answer earns half credit.</p></div>
      <div class="button-row"></div></details>`);
  const all = buttons(C, line, play);
  el.querySelector(".button-row").append(...all);
  return { el, buttons: all, settle: () => el.querySelector(".line-help-advice").remove() };
}

const api = { buttons, panel };

export default api;
