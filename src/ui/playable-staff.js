/* ui/playable-staff.js - a stave that plays when it is pressed. The stave and
 * its caption are one button, coloured while the music sounds.
 *
 * Default export: the module's API object.
 *   button(ctx, { caption, spec, sound, beatSec }) -> the button. `caption` is
 *        plain text; the rest is as in content/lesson-examples.js. Not for a
 *        stave in a question: its name for screen readers tells what the notes are.
 */
import notation from "../notation.js";

function colourWhilePlaying(audio, node) {
  if (!audio.isPlaying()) return;
  node.classList.add("playing");
  const stops = [];
  const done = () => {
    node.classList.remove("playing");
    stops.forEach((stop) => stop());
  };
  stops.push(audio.onCut(done), audio.onPlayingChange((playing) => { if (!playing) done(); }));
}

function button({ C, audio }, { caption, spec, sound, beatSec }) {
  const node = C.el(`<button type="button" class="playable-staff">${notation.staffHTML(spec)}<span class="playable-caption text-small">▶ ${C.escapeHtml(caption)}</span></button>`);
  node.setAttribute("aria-label", `Hear it: ${caption}. ${notation.describe(spec)}`);
  C.onPlayPress(node, () => {
    audio.events(sound, beatSec);
    colourWhilePlaying(audio, node);
  });
  return node;
}

const api = { button };

export default api;
