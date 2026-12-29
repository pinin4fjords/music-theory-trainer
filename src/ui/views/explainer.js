// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/explainer.js - the interactive "why" explainers.
 *
 * The index grid of explainers and labs, deep-link handling, and the page
 * shell around an opened explainer. The pages themselves live in
 * ui/explainers/, one file per explainer id, looked up in ui/explainers/registry.js
 * and handed the shared components and helpers as `env`. Each grounds a "why"
 * in sound and notation rather than prose alone.
 *
 * Default export: the module's API object.
 */
import staffEditor from "../../staff-editor.js";
import labsApi from "../../labs.js";
import cardPictures from "../card-pictures.js";
import labApi from "../lab.js";
import pianoCapture from "../quiz/piano-capture.js";
import explainers from "../explainers/registry.js";
import "../explainers/circle-of-fifths.js";
import "../explainers/temperament.js";
import "../explainers/harmonic-series.js";
import "../explainers/three-minors.js";
import "../explainers/build-triads.js";
import "../explainers/modes.js";
import "../explainers/note-values.js";
import "../explainers/four-clefs.js";
import "../explainers/keyboard.js";
import "../explainers/timbre.js";

function render(main, ctx, arg) {
  const C = ctx.C;
  const M = ctx.music;
  const N = ctx.notation;
  const A = ctx.audio;
  const TREBLE_RANGE = { minMidi: M.noteToMidi("A3"), maxMidi: M.noteToMidi("C6") };
  const byPitch = M.byPitch;

  const playBtn = (label, fn) => C.playButton(label, () => { try { fn(); } catch { /* ignore */ } });
  const controls = () => C.el(`<div class="explainer-controls"></div>`);
  const more = (html, title = "More about this") => C.el(`<details class="card lesson more-about"><summary>${title}</summary>${html}</details>`);
  const lessonCard = (html) => C.el(`<div class="card lesson">${html}</div>`);

  // Hands a page what is played on a connected keyboard, until the page is left.
  const stops = [];
  const followPiano = (host, text, play, floating) => stops.push(pianoCapture.followPiano(ctx, C, { host, text, play, floating }));
  const env = { C, M, N, A, SE: staffEditor, followPiano, TREBLE_RANGE, byPitch, playBtn, controls, lessonCard, more, navigate: (...to) => ctx.router.navigate(...to), offersPlay: ctx.offersPlay !== false };

  // Deep-link: open a specific explainer directly (from the hash, or a
  // "dig deeper" link). arg is the explainer id (string) or { open: id }.
  const openId = typeof arg === "string" ? arg : (arg && arg.open) || null;
  if (openId) {
    const target = ctx.content.explainers.find((e) => e.id === openId);
    if (target) { openExplainer(target); return () => stops.forEach((stop) => stop()); }
  }

  const view = C.el(`<div class="view"><h1 tabindex="-1">Explainers &amp; labs</h1><p class="muted">See and hear why the theory works. Pages marked Lab let you guess first, then test it. Nothing here is marked.</p></div>`);
  main.appendChild(view);
  ctx.content.explainerGroups.forEach((group) => {
    view.appendChild(C.el(`<h2 class="explainer-group">${group.title}</h2>`));
    view.appendChild(gridOf(group.explainers));
  });

  function gridOf(shown) {
    const grid = C.el(`<div class="grid"></div>`);
    shown.forEach((e) => {
      const hasLab = labsApi.forExplainer(e.id).length > 0;
      const badge = hasLab ? `<span class="pill outline topic-badge">Lab</span>` : "";
      grid.appendChild(C.cardButton(`${cardPictures.html(e.id)}<div class="topic-head"><h3 class="card-title">${e.title}</h3></div>${badge}<div class="why">${e.blurb}</div>`, () => ctx.router.navigate("explore", e.id), "picture-card"));
    });
    return grid;
  }

  function openExplainer(e) {
    C.clear(main);
    const v = C.el(`<div class="view"></div>`);
    v.appendChild(C.button("← Back", () => ctx.router.navigate("explore"), { className: "ghost" }));
    v.appendChild(C.el(`<h1 tabindex="-1" style="margin-top:14px">${e.title}</h1>`));
    labsApi.forExplainer(e.id).forEach((lab) => v.appendChild(labApi.render(lab, ctx)));
    const build = explainers.get(e.id);
    if (build) build(v, env);
    main.appendChild(v);
    C.focus(v.querySelector("h1"));
  }
}

const api = { render };

export default api;
