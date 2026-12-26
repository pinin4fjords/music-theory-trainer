// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { bootApp, buttonByText, finishSession, giveUp } from "./app-harness.js";

const { content, session, srs, topics } = globalThis.MTT;
const main = () => document.getElementById("main");
const NOW = new Date(2026, 0, 12, 19).getTime();

function stuck(now) {
  let card = srs.defaultCard();
  for (let day = 6; day > 1; day--) card = srs.update(card, { correct: false, now: srs.startOfDay(now, -day) + 19 * 3600000 });
  return card;
}

function drill(topicId, objectiveId, card) {
  const inst = bootApp({ now: () => NOW, seed: "stuck", state: { stateVersion: 3, srs: { [objectiveId]: card }, settings: { grade: 5, gradeChosen: true, sound: false } } });
  inst.router.navigate("quiz", { single: session.objectiveUnit(topics.find(content, topicId), objectiveId) });
  return inst;
}

const unit = session.scheduleUnits(session.gradeTopics(content, 5)).find((u) => u.grade === 5 && session.easierUnit(content, u, {}) && u.scheduledObjective.taskKind === "calculate");
const id = session.cardKey(unit);

describe("a skill that keeps being missed", () => {
  it("offers its lesson above the question, once a session", () => {
    drill(unit.id, id, stuck(NOW));
    let notes = 0;
    finishSession(() => { notes += main().querySelectorAll(".stuck-note").length; });
    expect(notes).toBe(1);

    drill(unit.id, id, stuck(NOW));
    expect(main().querySelector(".stuck-note").textContent).toMatch(/Want to go over it first/);
    buttonByText(/^Read the lesson first/).click();
    expect(document.querySelector('[role="dialog"]').textContent).toContain(unit.title);
  });

  it("offers the lesson and an easier skill at the end", () => {
    const inst = drill(unit.id, id, stuck(NOW));
    main().querySelector(".idk-btn").click();
    giveUp();
    buttonByText(/^Next$/).click();
    finishSession();
    const card = main().querySelector(".stuck-card");
    expect(card.querySelectorAll(".stuck-skill")).toHaveLength(1);
    const easier = session.easierUnit(content, unit, inst.store.srsMap());
    expect(card.textContent).toContain(`Lesson: ${unit.title}`);
    buttonByText(new RegExp(`^Practise: ${easier.scheduledObjective.title.replace(/[^\w ]/g, ".")}$`)).click();
    expect(inst.router.getCurrent()).toBe("quiz");
  });

  it("says nothing about a skill missed only a few times", () => {
    drill(unit.id, id, srs.update(srs.defaultCard(), { correct: false, now: NOW - 2 * srs.DAY }));
    expect(main().querySelector(".stuck-note")).toBeNull();
    finishSession();
    expect(main().querySelector(".stuck-card")).toBeNull();
  });
});
