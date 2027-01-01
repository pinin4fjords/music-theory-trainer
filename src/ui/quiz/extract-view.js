// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/extract-view.js - how a set of questions on one extract is laid out,
 * in practice and in a mock paper: the music stays on screen while the
 * questions change. Beside each other where the window is wide, and the music
 * pinned above the questions where it is not (.extract-set in styles.css).
 *
 * Default export: the module's API object.
 *   layout(C, view, prompt) -> { music, side }: takes the staves out of
 *        `prompt`, which keeps its words, and appends the set to `view`. `music`
 *        holds the staves and takes the sound buttons; `side` takes the questions
 *   partBox(C, part) -> { box, ask }: one part and, inside it, what it asks
 *   answerLine(C, { ask, right, partly, yours, answer, why, showing }) -> an answer looked back
 *        on: whether it was right, or `partly` so, what was given and, if not right, what was
 *        wanted, unless `answer` is empty. `showing` is an element to put last, if there is one
 *   addCredit(C, box, credit): adds the credit for real music to `box`, if there is one
 */

function layout(C, view, prompt) {
  const set = C.el(`<div class="extract-set"><div class="extract-music" data-pinned></div><div class="extract-side"></div></div>`);
  const [music, side] = set.children;
  const score = prompt.querySelector(".full-score");
  if (score) music.append(score);
  else music.append(...prompt.querySelectorAll(".staff-wrap"));
  view.appendChild(set);
  C.trackHeight(music, set, "--music-now");
  return { music, side };
}

function partBox(C, part) {
  const box = C.el(`<div class="extract-part"><div class="extract-ask" tabindex="-1">${part.prompt}</div></div>`);
  return { box, ask: box.firstChild };
}

const VERDICTS = { ok: ["✓", "Right."], part: ["◐", "Partly right."], bad: ["✗", "Wrong."] };

function answerLine(C, { ask, right, partly = false, yours, answer, why, showing = null }) {
  const verdict = right ? "ok" : partly ? "part" : "bad";
  const [sign, said] = VERDICTS[verdict];
  const line = C.el(`<div class="mock-part ${verdict}">${ask ? `<p class="mock-part-ask">${ask}</p>` : ""}`
    + `<div class="mock-part-answer"><span aria-hidden="true">${sign}</span>`
    + `<span class="sr-only">${said}</span> Your answer: ${yours}`
    + `${right || !answer ? "" : ` · Answer: <b>${answer}</b>`}</div>${why ? `<div class="why-line">${why}</div>` : ""}</div>`);
  if (showing) line.appendChild(showing);
  return line;
}

function addCredit(C, box, credit) {
  if (credit) box.appendChild(C.el(`<div class="about-music"><b>About this music</b>${credit}</div>`));
}

const api = { layout, partBox, answerLine, addCredit };

export default api;
