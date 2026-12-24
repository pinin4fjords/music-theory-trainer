/* ui/dig-deeper.js - the way from a topic to the explainer or lab behind it.
 *
 * Default export: the module's API object.
 *   button(ctx, topic, { label, before }) -> a button that opens the topic's
 *        explainer or lab in a modal, or null if it has neither. `before` runs
 *        first, and may return the element to give focus back to on closing.
 */
import labs from "../labs.js";
import labApi from "./lab.js";
import explainerView from "./views/explainer.js";

function button(ctx, topic, { label = "Dig deeper", before = null } = {}) {
  const explainer = (ctx.content.explainers || []).find((e) => e.id === topic.explainer);
  if (!explainer) return null;
  const lab = topic.lab && labs.byId(topic.lab);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dig-deeper";
  btn.innerHTML = `${lab ? "Try lab: " + lab.title : label + ": " + explainer.title} <span aria-hidden="true">→</span>`;
  btn.addEventListener("click", () => {
    const modal = ctx.C.openExplainerModal((before && before()) || btn);
    if (lab) {
      modal.body.appendChild(labApi.render(lab, ctx));
      return;
    }
    const navigate = (view, arg) => {
      modal.close();
      if (view !== "explore" || arg) ctx.router.navigate(view, arg);
    };
    explainerView.render(modal.body, { ...ctx, router: { ...ctx.router, navigate } }, explainer.id);
  });
  return btn;
}

const api = { button };

export default api;
