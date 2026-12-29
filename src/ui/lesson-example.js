// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/lesson-example.js - a lesson example (content/lesson-examples.js) on the
 * page: its stave, its keyboard ({ lit, labels }) or both under its caption, with
 * a button to hear it, which the stave presses too.
 *
 * Default export: the module's API object.
 *   figure(ctx, example) -> one example
 *   list(ctx, examples)  -> several, laid out together
 */
import notation from "../notation.js";
import staffSound from "../staff-sound.js";
import playableStaff from "./playable-staff.js";

// A single line longer than this is drawn on several staves, to stay readable in half a page or on a phone.
const MAX_COLUMNS = 14;
const stavesOf = (spec) => notation.wrap(spec, MAX_COLUMNS).map((system) => notation.staffHTML(system.spec)).join("");

// Lights the notes as they sound, unless the example sounds something other than what is written.
function followOf(spec, sound, beatSec) {
  const starts = staffSound.startsOf(spec);
  return starts.every((at) => sound.some((event) => event.at === at)) ? { sound, beatSec, starts } : null;
}

function figure(ctx, { caption, spec, keys, sound, beatSec }) {
  const { C, audio } = ctx;
  const node = C.el(`<figure class="lesson-example"><figcaption>${caption}</figcaption></figure>`);
  const name = `Hear it: ${notation.plainText(caption)}`;
  const play = () => audio.events(sound, beatSec);
  if (spec && sound) node.appendChild(playableStaff.node(ctx, stavesOf(spec), { name, play, follow: followOf(spec, sound, beatSec) }));
  else if (spec) node.appendChild(C.el(`<div class="staff-wrap">${stavesOf(spec)}</div>`));
  if (keys) node.appendChild(C.el(`<div class="kb-wrap">${notation.keyboardHTML(keys.lit, keys)}</div>`));
  if (sound && !spec) {
    const button = C.playButton("Hear it", play);
    button.setAttribute("aria-label", name);
    node.appendChild(button);
  }
  return node;
}

function list(ctx, examples) {
  const node = ctx.C.el(`<div class="lesson-examples"></div>`);
  examples.forEach((example) => node.appendChild(figure(ctx, example)));
  return node;
}

const api = { figure, list };

export default api;
