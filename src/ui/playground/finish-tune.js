/* ui/playground/finish-tune.js - write the last two bars of a real tune, then
 * compare your ending with the composer's.
 *
 * There is no right answer: comments (core/ending-notes.js) say what works and
 * what to try, and only a bar of the wrong length is called a mistake.
 *
 * Default export: the module's API object.
 */
import tunes from "../../content/tunes.js";
import buildTasks from "../../content/build-tasks.js";
import endingNotes from "../../core/ending-notes.js";
import rngApi from "../../core/rng.js";
import staffEditor from "../../staff-editor.js";

const LEAD = { fix: "Check", good: "Works well", idea: "You could" };

// The tune and the ending in progress, kept while the app is open.
let work = null;

// The next tune of `order` that has an ending to take off, from place `i`.
function tuneFrom(grade, seed, i) {
  const order = rngApi.create(seed).shuffle(tunes.pieces(grade));
  for (let step = 0; step < order.length; step++) {
    const at = (i + step) % order.length;
    const tune = tunes.build(rngApi.create(`${seed}-${at}`), grade, order[at]);
    if (tune) return { grade, seed, at, tune, ending: null, compared: false };
  }
  return null;
}

function render(view, ctx) {
  const { C, notation: N } = ctx;
  const { grade } = ctx.store.settings();
  if (!work || work.grade !== grade) work = tuneFrom(grade, ctx.rng.create(ctx.seed).seed, 0);
  if (!work) {
    view.appendChild(C.el(`<div class="card"><p>The tunes could not be loaded. Check your connection, then reload the page.</p></div>`));
    return;
  }
  const { tune } = work;
  const staff = (spec) => `<div class="staff-wrap">${N.staffHTML(spec)}</div>`;

  view.appendChild(C.el(`<p class="muted">Here are six bars of a real tune. Write the next two yourself to bring it to a close, then see what the composer did. There are many good endings.</p>`));

  const opening = view.appendChild(C.el(`<div class="card"><h2 class="card-title">The opening</h2>${tune.opening.map(staff).join("")}<div class="explainer-controls"></div>${tune.credit}</div>`));
  opening.querySelector(".explainer-controls").appendChild(C.playButton("Hear the opening", tune.playOpening));

  const yours = view.appendChild(C.el(`<div class="card"><h2 class="card-title">Your ending</h2></div>`));
  const editor = staffEditor.create({
    clef: tune.clef, keySignature: tune.keySignature, timeSignature: tune.timeSignature,
    ...tune.start, restore: work.ending,
    tools: ["duration", "dot", "rest", "insert"], range: buildTasks.EDITOR_RANGE[tune.clef],
    label: "Your ending: two bars to write",
    onChange: () => { work.ending = editor.snapshot(); if (work.compared) comment(); },
  });
  yours.appendChild(editor.el);
  const buttons = yours.appendChild(C.el(`<div class="explainer-controls"></div>`));
  buttons.append(
    C.playButton("Hear it with my ending", () => tune.play(editor.getModel())),
    C.button("Compare with the composer", compare),
    C.button("Start again", () => { editor.reset(); editor.focusFirst(); }, { className: "ghost" }),
    C.button("Another tune", () => { work = tuneFrom(grade, work.seed, work.at + 1); ctx.router.refresh(); }, { className: "ghost" }),
  );

  const comparison = view.appendChild(C.el(`<div class="card ending-comparison" hidden><h2 class="card-title" tabindex="-1">The composer's ending</h2>${staff(tune.composer)}
    <div class="explainer-controls"></div><h3 style="margin-top:18px">About yours</h3><ul class="ending-notes" aria-live="polite"></ul></div>`));
  comparison.querySelector(".explainer-controls").appendChild(C.playButton("Hear the composer's", () => tune.play()));

  function comment() {
    if (!work.ending) {
      comparison.querySelector(".ending-notes").innerHTML = "<li>You haven't written anything yet. Change the notes above, and what works will appear here.</li>";
      return;
    }
    comparison.querySelector(".ending-notes").innerHTML = endingNotes.notesOn({ model: editor.getModel(), lead: tune.lead, key: tune.key, mode: tune.mode })
      .map(({ kind, text }) => `<li><b>${LEAD[kind]}:</b> ${text}</li>`).join("");
  }
  function compare() {
    work.compared = true;
    comment();
    comparison.hidden = false;
    C.focus(comparison.querySelector("h2"));
  }
  if (work.compared) { comment(); comparison.hidden = false; }
}

const api = { render };

export default api;
