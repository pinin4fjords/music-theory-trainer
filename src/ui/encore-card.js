/* ui/encore-card.js - the real piece at the end of a practice session, chosen
 * by core/encore.js.
 *
 * Default export: the module's API object.
 *   card(ctx, session, rng) -> the card, or null when no piece fits.
 *        `session` is the questions asked, [{ q, correct }]
 */
import encore from "../core/encore.js";
import stimulus from "../content/aural/stimulus.js";

const KIND = { "OpenScore Lieder": "a song", "OpenScore String Quartets": "a string quartet" };

function card(ctx, session, rng) {
  const { C, excerpts } = ctx;
  const chosen = encore.choose({ session, excerpts: excerpts.matching("metre"), rng });
  if (!chosen) return null;
  const { excerpt } = chosen;
  const el = C.el(`<div class="card encore-card"><h2 class="card-title">Encore</h2>
    <p>You practised ${chosen.practised}. Here is ${chosen.passage}, from ${KIND[excerpt.provenance.corpus] || "a piece"} by ${excerpt.composer}. ${chosen.listen}</p>
    <div class="audio-row"></div>${excerpts.credit(excerpt)}</div>`);
  el.querySelector(".audio-row").appendChild(C.playButton("Hear it", stimulus.playable(stimulus.excerptStimulus(excerpt), stimulus.excerptPerf(excerpt))));
  return el;
}

const api = { card };

export default api;
