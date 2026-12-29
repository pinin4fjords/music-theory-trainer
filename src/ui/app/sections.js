// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/app/sections.js - the tabs that hold several pages, Learn and Library.
 *
 * Each is a `[data-section]` button in the header with a `nav.subtabs` strip of
 * the same name, which says what pages the section has. The strip shows on all
 * of them, and the header button opens the one last used, which this browser
 * remembers.
 *
 * Default export: a factory, `{ create({ doc, router, storage }) }`, returning
 * `show(name)` for the router's navigation hook.
 */
import components from "../components.js";
import routerApi from "../router.js";
import quizResume from "../../core/quiz-resume.js";

const KEY = "mtt.sections.v1";
const memory = quizResume.slot(KEY);

function create({ doc, router, storage }) {
  const last = memory.load(storage) || {};
  const sections = [...doc.querySelectorAll("nav.subtabs")].map((strip) => {
    const id = strip.dataset.section;
    const tabs = [...strip.querySelectorAll("[data-tab]")];
    const button = doc.querySelector(`header.appbar [data-section="${id}"]`);
    button.dataset.routes = tabs.flatMap((b) => [b.dataset.tab, b.dataset.routes || []].flat()).join(" ");
    button.addEventListener("click", () => {
      router.navigate((tabs.find((b) => b.dataset.tab === last[id]) || tabs[0]).dataset.tab);
    });
    return { id, strip, tabs };
  });
  if (sections.length) components.trackHeight(doc.querySelector("header.appbar"), doc.documentElement, "--appbar-h");

  function show(name) {
    sections.forEach(({ id, strip, tabs }) => {
      const tab = tabs.find((b) => routerApi.leadsTo(b, name));
      strip.hidden = !tab;
      if (!tab || last[id] === tab.dataset.tab) return;
      last[id] = tab.dataset.tab;
      memory.save(last, storage);
    });
    doc.documentElement.toggleAttribute("data-subtabs", sections.some(({ strip }) => !strip.hidden));
  }

  return { show };
}

const api = { KEY, create };

export default api;
