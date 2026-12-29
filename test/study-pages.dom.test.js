// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { answerCurrent, bootApp, button, drill as drillSkill, learnerRecord, main } from "./app-harness.js";
import content from "../src/content/index.js";
import labs from "../src/labs.js";
import studyPages from "../src/content/study-pages.js";
import playground from "../src/ui/views/playground.js";

const topics = [...content.grades, ...content.auralGrades].flatMap((g) => g.topics);

describe("the page that goes with a skill", () => {
  it("is one the app has, for a topic or skill the app has", () => {
    const exists = {
      explore: (id) => content.explainers.some((e) => e.id === id),
      lab: (id) => Boolean(labs.byId(id)),
      play: (id) => playground.ACTIVITIES.some((a) => a.id === id),
    };
    const { TOPIC_PAGE, SKILL_PAGE } = studyPages;
    [...Object.values(TOPIC_PAGE), ...Object.values(SKILL_PAGE)].filter(Boolean).forEach((page) => {
      const [kind, id] = page.split("/");
      expect(exists[kind](id), page).toBe(true);
    });
    const topicIds = topics.map((t) => t.id), skillIds = topics.flatMap((t) => t.objectives.map((o) => o.id));
    expect(Object.keys(TOPIC_PAGE).filter((id) => !topicIds.includes(id))).toEqual([]);
    expect(Object.keys(SKILL_PAGE).filter((id) => !skillIds.includes(id))).toEqual([]);
  });

  it("is set for a skill only where it differs from its topic's", () => {
    topics.forEach((t) => t.objectives.forEach(({ id }) => {
      if (id in studyPages.SKILL_PAGE) expect(studyPages.pageFor(t, id), id).not.toBe(studyPages.pageFor(t));
    }));
  });
});

describe("the links under an answer", () => {
  const modal = () => document.querySelector(".explainer-modal-panel");
  const links = () => [...main().querySelectorAll(".reveal .dig-deeper")].map((b) => b.textContent.replace(" →", ""));
  const click = (text) => [...document.querySelectorAll(".dig-deeper")].find((b) => b.textContent.startsWith(text)).click();
  function answer(topicId, skill) {
    const inst = bootApp({ seed: "pages", state: { stateVersion: 4, srs: {}, settings: { grade: 5, gradeChosen: true } } });
    drillSkill(inst, topicId, skill);
    answerCurrent();
    return inst;
  }

  it("open the lesson over the question, which is there when it closes", () => {
    const inst = answer("g1-stems", "notation.stem-direction.g1");
    expect(links()).toEqual([expect.stringMatching(/^Read the lesson: /)]);
    click("Read the lesson");
    expect(modal().querySelector(".why-box")).toBeTruthy();
    document.querySelector(".explainer-modal-close").click();
    expect(inst.router.getCurrent()).toBe("quiz");
    expect(main().querySelector(".reveal")).toBeTruthy();
  });

  it("offer the skill's own page, not its topic's", () => {
    answer("g1-keys", "keys.signature.g1");
    expect(links()[1]).toBe("Dig deeper: The circle of fifths");
    answer("g1-keys", "intervals.number.g1");
    expect(links()[1]).toBe("Try it yourself: Find the interval");
  });

  it("open an activity at the question's grade, and keep the learner in the session", () => {
    const inst = answer("g1-keys", "intervals.number.g1");
    const before = learnerRecord(inst);
    click("Try it yourself");
    expect(modal().querySelector("h2").textContent).toMatch(/^In .+ major, find the /);
    button(/^How big is an interval/).click();
    expect(modal().querySelector("h1").textContent).toBe("How big is an interval?");
    button(/^Play Find the interval$/).click();
    expect(modal().querySelector("h1").textContent).toBe("Find the interval");
    expect(inst.router.getCurrent()).toBe("quiz");
    document.querySelector(".explainer-modal-close").click();
    expect(main().querySelector(".reveal")).toBeTruthy();
    expect(learnerRecord(inst)).toBe(before);
  });

  it("restart an activity inside the dialog", () => {
    const inst = answer("g1-keys", "keys.degree-number.g1");
    click("Try it yourself");
    button(/^Triad$/).click();
    expect(modal().querySelector("#pg-quality")).toBeTruthy();
    expect(inst.router.getCurrent()).toBe("quiz");
  });

  it("offer no activity before the answer", () => {
    const inst = bootApp({ seed: "pages" });
    drillSkill(inst, "g1-keys", "intervals.number.g1");
    click("Read the lesson first");
    expect(modal().querySelector(".dig-deeper")).toBeNull();
  });

  it("offer no activity before the answer from inside the lesson or an explainer", () => {
    const inst = bootApp({ seed: "pages" });
    drillSkill(inst, "g1-aural-sing", "aural-pitch.echo.perform.g1");
    click("Read the lesson first");
    expect(modal().textContent).toMatch(/Sing in tune/);
    expect(modal().querySelector('a[href^="#play/"]')).toBeNull();
    document.querySelector(".explainer-modal-close").click();
    drillSkill(inst, "g3-quality", "intervals.quality.identify.g3");
    click("Read the lesson first");
    click("Dig deeper");
    expect(modal().querySelector("h1").textContent).toBe("How big is an interval?");
    expect(modal().textContent).not.toMatch(/Find the interval/);
  });

  it("follow a lesson's own links in the dialog", () => {
    const inst = answer("g3-aural-intervals", "aural-pitch.interval.identify.g3");
    click("Read the lesson");
    const link = modal().querySelector('a[href^="#learn/"]');
    const title = inst.ctx.topics.find(content, link.getAttribute("href").split("/")[1]).title;
    link.click();
    expect(modal().querySelector("h2").innerHTML).toBe(title);
    expect(inst.router.getCurrent()).toBe("quiz");
  });
});
