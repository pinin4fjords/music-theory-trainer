/* ui/app/sections.js - the tabs that hold several pages, Learn and Library.
 *
 * Each is a `[data-section]` button in the header with a `nav.subtabs` strip of
 * the same name beneath it. The strip shows on the section's own pages, and the
 * header button opens the page last used, which this browser remembers.
 *
 * Default export: a factory, `{ create({ doc, router, storage }) }`, returning
 * `show(name)` for the router's navigation hook.
 */
import components from "../components.js";
import quizResume from "../../core/quiz-resume.js";

const KEY = "mtt.sections.v1";
const memory = quizResume.slot(KEY);

function create({ doc, router, storage }) {
  const strips = [...doc.querySelectorAll("nav.subtabs")];
  const last = memory.load(storage) || {};

  function lastTab(strip) {
    const tabs = [...strip.querySelectorAll("[data-tab]")].map((b) => b.dataset.tab);
    const saved = last[strip.dataset.section];
    return tabs.includes(saved) ? saved : tabs[0];
  }

  strips.forEach((strip) => {
    doc.querySelector(`header.appbar [data-section="${strip.dataset.section}"]`)
      .addEventListener("click", () => router.navigate(lastTab(strip)));
  });

  const header = doc.querySelector("header.appbar");
  if (strips.length) components.trackHeight(header, doc.documentElement, "--appbar-h");

  function show(name) {
    let shown = false;
    strips.forEach((strip) => {
      const tab = [...strip.querySelectorAll("[data-tab]")]
        .find((b) => b.dataset.tab === name || (b.dataset.routes || "").split(" ").includes(name));
      strip.hidden = !tab || tab.dataset.tab !== name;
      shown = shown || !strip.hidden;
      if (!tab || last[strip.dataset.section] === tab.dataset.tab) return;
      last[strip.dataset.section] = tab.dataset.tab;
      memory.save(last, storage);
    });
    doc.documentElement.toggleAttribute("data-subtabs", shown);
  }

  return { show };
}

const api = { KEY, create };

export default api;
