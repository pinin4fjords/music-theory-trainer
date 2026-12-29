// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/dig-deeper.js - the way from a topic to its lesson, and to the explainer,
 * lab or Playground activity that goes with it, over the page being read.
 *
 * Default export: the module's API object.
 *   link(html, onClick) -> the button, styled as a link with an arrow
 *   openPage(ctx, page, { opener, grade, play }) opens a page (content/study-pages.js)
 *        in a modal. Going on to another page, or starting it again, stays in the modal.
 *        Without `play` it offers no Playground activity.
 *   button(ctx, topic, { objectiveId, play, opener, onOpen }) -> a link that opens
 *        the skill's page, or its topic's; null if there is none, or if it is a
 *        Playground activity and `play` is false. `onOpen` runs first; focus
 *        goes back to `opener` on closing, by default the link.
 */
import studyPages from "../content/study-pages.js";
import labs from "../labs.js";
import labApi from "./lab.js";
import explainerView from "./views/explainer.js";
import playground from "./views/playground.js";

/** @type {Record<string, { name: string, verb: string, find: Function, render: Function }>} */
const KINDS = {
  explore: {
    find: (ctx, id) => ctx.content.explainers.find((e) => e.id === id),
    name: "Explainer",
    verb: "Dig deeper",
    render: (body, ctx, { id }) => explainerView.render(body, ctx, id),
  },
  lab: {
    find: (_ctx, id) => labs.byId(id),
    name: "Lab",
    verb: "Try lab",
    render: (body, ctx, lab) => { body.appendChild(labApi.render(lab, ctx)); },
  },
  play: {
    find: (_ctx, id) => playground.ACTIVITIES.find((a) => a.id === id),
    name: "Activity",
    verb: "Try it yourself",
    render: (body, ctx, activity) => playground.open(body, ctx, activity),
  },
};

function resolve(ctx, page) {
  const [kind, id] = (page || "").split("/");
  const found = KINDS[kind] && KINDS[kind].find(ctx, id);
  return found ? { ...KINDS[kind], found } : null;
}

function link(html, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dig-deeper";
  btn.innerHTML = `${html} <span aria-hidden="true">→</span>`;
  btn.addEventListener("click", onClick);
  return btn;
}

function openPage(ctx, page, { opener = null, grade = null, play = true } = {}) {
  const { C } = ctx;
  let leave = null;
  const stop = () => { if (leave) leave(); leave = null; };
  const modal = C.openExplainerModal(opener, { label: resolve(ctx, page).name, onClose: stop });
  show(page);

  function show(shown) {
    stop();
    ctx.audio.cancel();
    C.clear(modal.body);
    const { found, render } = resolve(ctx, shown);
    const router = { ...ctx.router, navigate, refresh: () => show(shown) };
    const left = render(modal.body, { ...ctx, router, playGrade: grade, offersPlay: play }, found);
    leave = typeof left === "function" ? left : null;
    const heading = modal.body.querySelector("h1, h2");
    if (heading) C.focus(heading);
  }

  function navigate(view, arg) {
    if (arg && resolve(ctx, `${view}/${arg}`)) { show(`${view}/${arg}`); return; }
    modal.close();
    if (arg || !KINDS[view]) ctx.router.navigate(view, arg);
  }
}

/**
 * @param {any} ctx
 * @param {any} topic
 * @param {{ objectiveId?: string, play?: boolean, opener?: HTMLElement | null, onOpen?: () => void }} [options]
 */
function button(ctx, topic, { objectiveId, play = true, opener = null, onOpen = () => {} } = {}) {
  const page = studyPages.pageFor(topic, objectiveId);
  const target = resolve(ctx, page);
  if (!target || (!play && target.name === KINDS.play.name)) return null;
  const btn = link(`${target.verb}: ${target.found.title}`, () => {
    onOpen();
    openPage(ctx, page, { opener: opener || btn, grade: topic.grade, play });
  });
  return btn;
}

const api = { link, openPage, button };

export default api;
