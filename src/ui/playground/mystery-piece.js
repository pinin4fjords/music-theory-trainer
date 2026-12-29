// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/playground/mystery-piece.js - "Mystery piece": one real passage a day,
 * whose period the player works out by ear, with clues for the asking.
 *
 * Default export: the module's API object.
 */
import srs from "../../core/srs.js";
import auralData from "../../content/aural/data.js";
import mystery from "../../content/mystery.js";
import stimulus from "../../content/aural/stimulus.js";
import extractView from "../quiz/extract-view.js";

// The day's guesses and clues, kept while the app is open.
let work = null;

const count = (n, one) => `${n} ${one}${n === 1 ? "" : one === "guess" ? "es" : "s"}`;

function render(view, ctx) {
  const { C, excerpts } = ctx;
  const day = srs.dayKey(ctx.now());
  const all = excerpts.matching("period");
  const piece = mystery.pieceFor(day, all);
  if (!piece) {
    view.appendChild(C.musicMissing());
    return;
  }
  if (!work || work.day !== day) work = { day, clues: [], wrong: [], solved: false };
  const nextClue = () => mystery.clue(piece, work.clues.length, work.wrong);
  const { name: answer } = piece.facts.period;
  const heard = mystery.heard(piece);

  view.appendChild(C.el(`<p class="muted">A new piece every day, the same for everyone. Listen, then decide when it was written.</p>`));
  const card = view.appendChild(C.el(`<div class="card"><h2 class="card-title">Today's piece</h2><div class="audio-row" style="margin-top:12px"></div>
    <ul class="mystery-clues" aria-live="polite"></ul><div class="explainer-controls"></div></div>`));
  card.querySelector(".audio-row").appendChild(C.playButton("Hear it", stimulus.playable(stimulus.excerptStimulus(piece), stimulus.excerptPerf(piece))));
  const list = card.querySelector(".mystery-clues");
  const clueButton = C.button("Give me a clue", () => {
    work.clues.push(nextClue());
    addClue(work.clues.at(-1));
    update();
    if (clueButton.hidden) C.focus(list.lastElementChild);
  }, { className: "ghost" });
  card.querySelector(".explainer-controls").appendChild(clueButton);

  const guess = view.appendChild(C.el(`<div class="card"><h2 class="card-title">When was it written?</h2><div class="grid mystery-periods" style="margin-top:12px"></div><p class="mystery-status" role="status"></p></div>`));
  const status = guess.querySelector(".mystery-status");
  const choices = auralData.PERIODS.map((period) => {
    const button = C.cardButton(`<h3 class="card-title">${period}</h3><div class="why">Often has ${mystery.habitsOf(period, all)}.</div>`, () => choose(period));
    guess.querySelector(".mystery-periods").appendChild(button);
    return { period, button };
  });

  const reveal = view.appendChild(C.el(`<div class="card mystery-reveal" hidden><h2 class="card-title" tabindex="-1"></h2>
    ${heard.length ? `<p>In this piece:</p><ul>${heard.map((fact) => `<li>${fact}</li>`).join("")}</ul>` : ""}<p>${answer} music often has ${mystery.habitsOf(answer, all)}, though a short passage may show none of it.</p><p class="muted">There is another piece tomorrow.</p></div>`));
  extractView.addCredit(C, reveal, stimulus.creditWithScore(piece));

  function addClue(text) { list.appendChild(C.el(`<li tabindex="-1">${text}</li>`)); }

  function choose(period) {
    if (period !== answer) {
      work.wrong.push(period);
      update();
      status.textContent = `Not ${period}, which often has ${mystery.habitsOf(period, all)}. Listen again, or ask for a clue.`;
      C.focus(choices.find((c) => !c.button.disabled).button);
      return;
    }
    work.solved = true;
    update();
    C.focus(reveal.querySelector("h2"));
  }

  function update() {
    clueButton.hidden = work.solved || !nextClue();
    choices.forEach(({ period, button }) => {
      button.disabled = work.wrong.includes(period);
      if (button.disabled) button.querySelector(".why").textContent = "Not this one.";
    });
    list.hidden = work.solved;
    guess.hidden = work.solved;
    reveal.hidden = !work.solved;
    if (!work.solved) return;
    reveal.querySelector("details").open = true;
    reveal.querySelector("h2").textContent = `${answer}: found in ${count(work.wrong.length + 1, "guess")}, with ${work.clues.length ? count(work.clues.length, "clue") : "no clues"}`;
  }

  work.clues.forEach(addClue);
  update();
}

const api = { render };

export default api;
