// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/dig-deeper.js - the way from a topic to the explainer or lab behind it.
 *
 * Default export: the module's API object.
 *   link(html, onClick) -> the button, styled as a link with an arrow
 *   openLab(ctx, lab, trigger) opens a lab in a modal over the page
 *   button(ctx, topic, { opener, onOpen }) -> a link that opens the topic's
 *        explainer or lab in a modal, or null if it has neither. `onOpen` runs
 *        first; focus goes back to `opener` on closing, by default the link.
 */
import labs from "../labs.js";
import labApi from "./lab.js";
import explainerView from "./views/explainer.js";

function link(html, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dig-deeper";
  btn.innerHTML = `${html} <span aria-hidden="true">→</span>`;
  btn.addEventListener("click", onClick);
  return btn;
}

function openLab(ctx, lab, trigger) {
  ctx.C.openExplainerModal(trigger).body.appendChild(labApi.render(lab, ctx));
}

function button(ctx, topic, { opener = null, onOpen = () => {} } = {}) {
  const explainer = (ctx.content.explainers || []).find((e) => e.id === topic.explainer);
  if (!explainer) return null;
  const lab = topic.lab && labs.byId(topic.lab);
  const btn = link(lab ? `Try lab: ${lab.title}` : `Dig deeper: ${explainer.title}`, () => {
    onOpen();
    if (lab) { openLab(ctx, lab, opener || btn); return; }
    let leave = null;
    const modal = ctx.C.openExplainerModal(opener || btn, { onClose: () => { if (leave) leave(); } });
    const navigate = (view, arg) => {
      modal.close();
      if (view !== "explore" || arg) ctx.router.navigate(view, arg);
    };
    leave = explainerView.render(modal.body, { ...ctx, router: { ...ctx.router, navigate } }, explainer.id);
  });
  return btn;
}

const api = { link, openLab, button };

export default api;
