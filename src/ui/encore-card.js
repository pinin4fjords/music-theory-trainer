// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/encore-card.js - the real piece at the end of a practice session, chosen
 * by core/encore.js.
 *
 * Default export: the module's API object.
 *   card(ctx, session, rng) -> the card, or null when no piece fits.
 *        `session` is the questions asked, [{ q, correct }]
 */
import digDeeper from "./dig-deeper.js";
import encore from "../core/encore.js";
import stimulus from "../content/aural/stimulus.js";
import playableStaff from "./playable-staff.js";
import printedScore from "./printed-score.js";

function card(ctx, session, rng) {
  const { C, excerpts } = ctx;
  const chosen = encore.choose({ session, excerpts: excerpts.matching("metre"), rng });
  if (!chosen) return null;
  const { excerpt } = chosen;
  const el = C.el(`<div class="card encore-card"><h2 class="card-title">Encore</h2>
    <p>You practised <b>${chosen.practised}</b>. Here is ${chosen.passage}, from ${excerpts.kindOf(excerpt)} by ${excerpt.composer}. ${chosen.listen}</p>
    <div class="audio-row"></div>${stimulus.creditWithScore(excerpt)}</div>`);
  const play = stimulus.playable(stimulus.excerptStimulus(excerpt), stimulus.excerptPerf(excerpt));
  const row = el.querySelector(".audio-row");
  const melody = printedScore.melodySpecs(excerpt);
  if (melody) {
    row.appendChild(playableStaff.node(ctx, printedScore.melodyHtml(melody), { play }));
    if (excerpts.events(excerpt).some((e) => e.voice !== "melody")) row.after(C.el(`<p class="muted text-small">This is the melody. You will hear the other parts with it.</p>`));
  } else row.appendChild(C.playButton("Hear it", play));
  el.appendChild(digDeeper.link("Finish a real tune yourself", () => ctx.router.navigate("play", "finish-tune")));
  return el;
}

const api = { card };

export default api;
