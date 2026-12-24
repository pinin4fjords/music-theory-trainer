/* ui/lesson-example.js - a lesson example (content/lesson-examples.js) on the
 * page: its stave, its keyboard ({ lit, labels }) or both under its caption, with
 * a button to hear it.
 *
 * Default export: the module's API object.
 *   figure(ctx, example) -> one example
 *   list(ctx, examples)  -> several, laid out together
 */
import notation from "../notation.js";

function figure(ctx, { caption, spec, keys, sound, beatSec }) {
  const node = ctx.C.el(`<figure class="lesson-example"><figcaption>${caption}</figcaption>`
    + (spec ? `<div class="staff-wrap">${notation.staffHTML(spec)}</div>` : "")
    + (keys ? `<div class="kb-wrap">${notation.keyboardHTML(keys.lit, keys)}</div>` : "") + "</figure>");
  if (sound) {
    const play = ctx.C.playButton("Hear it", () => ctx.audio.events(sound, beatSec));
    play.setAttribute("aria-label", `Hear it: ${notation.plainText(caption)}`);
    node.appendChild(play);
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
