/* ui/quiz/extract-view.js - how a set of questions on one extract is laid out,
 * in practice and in a mock paper: the music stays on screen while the
 * questions change. Beside each other where the window is wide, and the music
 * pinned above the questions where it is not (.extract-set in styles.css).
 *
 * Default export: the module's API object.
 *   layout(C, view, prompt) -> { set, music, side }: takes the staves out of
 *        `prompt`, which keeps its words, and appends the set to `view`. `music`
 *        holds the staves and takes the sound buttons; `side` takes the questions
 *   aboutMusic(q) -> HTML crediting the real music a set prints, or ""
 */

function layout(C, view, prompt) {
  const set = C.el(`<div class="extract-set"><div class="extract-music"></div><div class="extract-side"></div></div>`);
  const [music, side] = set.children;
  music.append(...prompt.querySelectorAll(".staff-wrap"));
  view.appendChild(set);
  return { set, music, side };
}

function aboutMusic(q) {
  return q.extract && q.extract.credit ? `<div class="about-music"><b>About this music</b>${q.extract.credit}</div>` : "";
}

const api = { layout, aboutMusic };

export default api;
