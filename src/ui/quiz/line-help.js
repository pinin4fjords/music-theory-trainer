/* ui/quiz/line-help.js - practice help for following one line of several.
 *
 * A question whose answer is one line of a texture carries `line`: { which,
 * hear(balance) } (see content/aural/generators/pitch.js). The help plays the
 * whole texture evenly, that line louder than the rest, or that line alone. It
 * belongs to practice: the exam simulation never shows it.
 *
 * Default export: the module's API object.
 *   buttons(C, line, play) -> its play buttons; play(balance) makes the sound
 *   panel(C, line, play)   -> { el, buttons, used(), settle() }: the folded
 *        help for a question not yet answered. used() says whether the line has
 *        been singled out, and settle() drops the note about credit.
 */

const CHOICES = [
  { balance: "even", label: () => "All lines, evenly" },
  { balance: "louder", label: (which) => `${which} line louder` },
  { balance: "alone", label: (which) => `${which} line alone` },
];

function buttons(C, { which }, play) {
  const name = which[0].toUpperCase() + which.slice(1);
  return CHOICES.map(({ balance, label }) => C.playButton(label(name), () => play(balance)));
}

function panel(C, line, play) {
  let used = false;
  const el = C.el(`<details class="line-help"><summary>Can't pick out the ${line.which} line?</summary>
      <p class="text-small">Compare these, then try again with every line sounding evenly.</p>
      <p class="muted text-small line-help-credit">This help is for practice only. If you hear your line louder or alone before you answer, a right answer earns half credit.</p>
      <div class="button-row"></div></details>`);
  const all = buttons(C, line, (balance) => {
    if (balance !== "even") used = true;
    play(balance);
  });
  el.querySelector(".button-row").append(...all);
  return { el, buttons: all, used: () => used, settle: () => el.querySelector(".line-help-credit").remove() };
}

const api = { buttons, panel };

export default api;
