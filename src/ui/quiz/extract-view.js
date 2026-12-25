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
 *   answerLine(C, { ask, right, yours, answer, why }) -> an answer looked back
 *        on: whether it was right, what was given and, if wrong, what was wanted
 *   addCredit(C, box, q): credits the real music a set prints, if it does
 */

function layout(C, view, prompt) {
  const set = C.el(`<div class="extract-set"><div class="extract-music" data-pinned></div><div class="extract-side"></div></div>`);
  const [music, side] = set.children;
  const score = prompt.querySelector(".full-score");
  if (score) {
    // Too tall to pin whole, so it scrolls in its own pane, which the keyboard has to reach.
    Object.entries({ tabindex: "0", role: "region", "aria-label": "Score" }).forEach(([name, value]) => score.setAttribute(name, value));
    music.append(score);
  } else music.append(...prompt.querySelectorAll(".staff-wrap"));
  view.appendChild(set);
  C.trackHeight(music, set, "--music-now");
  return { music, side };
}

function partBox(C, part) {
  const box = C.el(`<div class="extract-part"><div class="extract-ask" tabindex="-1">${part.prompt}</div></div>`);
  return { box, ask: box.firstChild };
}

function answerLine(C, { ask, right, yours, answer, why }) {
  return C.el(`<div class="mock-part ${right ? "ok" : "bad"}">${ask ? `<p class="mock-part-ask">${ask}</p>` : ""}`
    + `<div class="mock-part-answer"><span aria-hidden="true">${right ? "✓" : "✗"}</span>`
    + `<span class="sr-only">${right ? "Right." : "Wrong."}</span> Your answer: ${yours}`
    + `${right ? "" : ` · Answer: <b>${answer}</b>`}</div>${why ? `<div class="why-line">${why}</div>` : ""}</div>`);
}

function addCredit(C, box, q) {
  if (q.extract && q.extract.credit) box.appendChild(C.el(`<div class="about-music"><b>About this music</b>${q.extract.credit}</div>`));
}

const api = { layout, partBox, answerLine, addCredit };

export default api;
