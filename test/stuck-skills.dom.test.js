// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { bootApp, buttonByText, drill, finishSession, giveUp, main } from "./app-harness.js";
import { stuckCard } from "./srs-fixtures.js";

const { content, session, srs } = globalThis.MTT;
const NOW = new Date(2026, 0, 12, 19).getTime();

const unit = session.scheduleUnits(session.gradeTopics(content, 5)).find((u) => u.grade === 5 && session.easierUnit(content, u, {}) && u.scheduledObjective.taskKind === "calculate");
const id = session.cardKey(unit);

function drillWith(card) {
  const inst = bootApp({ now: () => NOW, seed: "stuck", state: { stateVersion: 4, srs: { [id]: card }, settings: { grade: 5, gradeChosen: true, sound: false } } });
  drill(inst, unit.id, id);
  return inst;
}

describe("a skill that keeps being missed", () => {
  it("offers its lesson above the question, once a session", () => {
    drillWith(stuckCard(NOW - 2 * srs.DAY));
    let notes = 0;
    finishSession(() => { notes += main().querySelectorAll(".stuck-note").length; });
    expect(notes).toBe(1);

    drillWith(stuckCard(NOW - 2 * srs.DAY));
    expect(main().querySelector(".stuck-note").textContent).toMatch(/Want to go over it first/);
    buttonByText(/^Read the lesson first/).click();
    expect(document.querySelector('[role="dialog"]').textContent).toContain(unit.title);
  });

  it("offers the lesson and an easier skill at the end", () => {
    const inst = drillWith(stuckCard(NOW - 2 * srs.DAY));
    main().querySelector(".idk-btn").click();
    giveUp();
    buttonByText(/^Next$/).click();
    finishSession();
    const card = main().querySelector(".stuck-card");
    expect(card.querySelectorAll(".stuck-skill")).toHaveLength(1);
    const easier = session.easierUnit(content, unit, inst.store.srsMap());
    expect(card.textContent).toContain(`Lesson: ${unit.title}`);
    buttonByText(new RegExp(`^Practise: ${easier.scheduledObjective.title.replace(/[^\w ]/g, ".")}`)).click();
    expect(inst.router.getCurrent()).toBe("quiz");
  });

  it("says nothing about a skill missed only a few times", () => {
    drillWith(srs.update(srs.defaultCard(), { correct: false, now: NOW - 2 * srs.DAY }));
    expect(main().querySelector(".stuck-note")).toBeNull();
    finishSession();
    expect(main().querySelector(".stuck-card")).toBeNull();
  });
});
