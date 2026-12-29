// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { answerCurrent, drill, main, openPage } from "./app-harness.js";

const { content } = globalThis.MTT;

const RETURNING = {
  stateVersion: 4,
  srs: {},
  labNotes: {},
  settings: { grade: 5, gradeChosen: true, sound: false, theme: "system" },
};

let instance;
beforeEach(() => {
  window.location.hash = "";
  instance = openPage({ state: RETURNING, seed: "lab-dom" });
});

describe("DOM - shared music labs", () => {
  it("renders every lab through the same four-stage component", () => {
    const explainers = ["cents", "consonance", "timbre", "monochord", "metre", "streaming", "break-the-rules"];
    explainers.forEach((explainer) => {
      instance.router.navigate("explore", explainer);
      const lab = document.querySelector(".music-lab");
      expect(lab).toBeTruthy();
      expect(document.querySelectorAll(".music-lab")).toHaveLength(1);
      expect(lab.querySelectorAll(".lab-step")).toHaveLength(4);
      expect(lab.querySelector(".lab-diagram, .lab-visual .staff").getAttribute("aria-label").length).toBeGreaterThan(20);
      expect(lab.querySelector(".lab-manipulate .lab-audio .audio-btn")).toBeTruthy();
      expect(lab.querySelector(".lab-step-body .lab-audio")).toBeNull();
      expect(lab.querySelectorAll(".lab-explanation")).toHaveLength(2);
      expect(lab.querySelector(".lab-explanation summary").textContent).toBe("How it works");
      expect([...lab.querySelectorAll(".lab-explanation")].map((section) => section.open)).toEqual([true, false]);
      expect(lab.querySelector(".lab-predict").textContent, "coaching before the guess").not.toMatch(/Try this/);
      expect(lab.querySelector(".lab-audio ~ .lab-practice").textContent).toMatch(/Try this/);
      expect([...lab.querySelectorAll(".lab-explanation summary")].map((summary) => summary.textContent)).not.toContain("Practice");
      expect(lab.querySelectorAll(".lab-explanation[open] .lab-explanation-limit")).toHaveLength(3);
      expect(lab.textContent).toMatch(/What is measured/);
      expect(lab.textContent).toMatch(/Where this explanation has limits/);
      expect(lab.textContent).toMatch(/What musicians and traditions decide/);
      expect(lab.querySelector(".lab-text-alternative").textContent.length).toBeGreaterThan(20);
    });
  });

  it("puts one tune on many instruments under the timbre lab", () => {
    instance.router.navigate("explore", "timbre");
    const buttons = [...document.querySelectorAll(".music-lab ~ .card .instrument-sounds button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toContain("Clarinet: hear a tune");
    expect(new Set(buttons.map((b) => b.textContent)).size).toBe(buttons.length);
  });

  it("uses labelled native controls and updates a deterministic text result", () => {
    instance.router.navigate("explore", "consonance");
    const offset = document.querySelector('[data-lab-control="offset"]');
    expect(offset.tagName).toBe("INPUT");
    expect(offset.closest("label")).toBeTruthy();
    offset.value = "7";
    offset.dispatchEvent(new Event("input", { bubbles: true }));
    expect(document.querySelector(".lab-result-headline").textContent).toBe("7 beats per second");
    expect(document.querySelector(".lab-text-alternative").textContent).toMatch(/7 loudness peaks each second/);
    expect(document.querySelector(".lab-beat-diagram").getAttribute("aria-label")).toMatch(/7 amplitude beats/);
  });

  it("integrates the monochord graphic and fraction controls into the shared lab", () => {
    instance.router.navigate("explore", "monochord");
    expect(document.querySelectorAll(".view > .card")).toHaveLength(1);
    expect(document.querySelector(".lab-string")).toBeTruthy();
    const twoThirds = [...document.querySelectorAll(".lab-preset")].find((button) => button.textContent.includes("Two-thirds"));
    twoThirds.click();
    expect(Number(document.querySelector('[data-lab-control="length"]').value)).toBe(80);
    expect(document.querySelector(".lab-visual-caption").textContent).toMatch(/66.7 percent/);
    expect(document.querySelector(".lab-result-headline").textContent).toBe("Fundamental ≈ 79.06 Hz");
  });

  it("autosaves one optional note on its lab without changing mastery", () => {
    instance.router.navigate("explore", "consonance");
    const prediction = document.querySelector("[data-lab-prediction]");
    const observation = document.querySelector("[data-lab-observation]");
    prediction.value = "Four pulses";
    prediction.dispatchEvent(new Event("change", { bubbles: true }));
    observation.value = "A regular wobble";
    observation.dispatchEvent(new Event("change", { bubbles: true }));
    expect(instance.store.get().labNotes.beating.prediction).toBe("Four pulses");
    expect(instance.store.get().labNotes.beating.observation).toBe("A regular wobble");
    expect(instance.store.get().totalAnswered).toBe(0);
    expect(instance.store.srsMap()).toEqual({});
    expect(document.querySelector(".lab-note-status").textContent).toMatch(/Saved automatically/);

    instance.router.navigate("explore");
    expect(document.querySelector(".lab-note")).toBeNull();
    instance.router.navigate("explore", "consonance");
    expect(document.querySelector(".lab-note summary").textContent).toBe("Edit saved note");
    expect(document.querySelector("[data-lab-prediction]").value).toBe("Four pulses");
    expect(document.querySelector("[data-lab-observation]").value).toBe("A regular wobble");
  });

  it("puts every explainer under a heading, the basics first", () => {
    instance.router.navigate("explore");
    const shown = [...document.querySelectorAll("#main h2, #main h3")].map((h) => `${h.tagName} ${h.textContent}`);
    expect(shown).toEqual(content.explainerGroups.flatMap((g) => [`H2 ${g.title}`, ...g.explainers.map((e) => `H3 ${e.title}`)]));
    expect(shown[0]).toBe("H2 Notes and rhythm");
  });

  it.each(content.explainers.map((e) => e.id))("opens %s with something to do, after a sentence or two", (id) => {
    instance.router.navigate("explore", id);
    const heading = main().querySelector("h1");
    const after = (node) => heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING;
    const control = [...main().querySelectorAll("button, select, input, .staff-editor")].find(after);
    const read = document.createRange();
    read.setStartAfter(heading);
    read.setEndBefore(control);
    expect(read.toString().match(/\S+/g).length).toBeLessThanOrEqual(60);
    const fold = main().querySelector(".more-about");
    if (fold) expect(control.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("links interval lessons to the page that sizes intervals", () => {
    instance.router.navigate("learn", "g3-quality");
    expect(document.querySelector(".dig-deeper").textContent).toMatch(/How big is an interval\?/);
  });

  it("links a lesson directly to its relevant lab in the explainer modal", () => {
    instance.router.navigate("learn", "g3-compound");
    const button = document.querySelector(".dig-deeper");
    expect(button.textContent).toMatch(/Try lab: Hear a pulse become metre/);
    button.click();
    expect(document.querySelector(".explainer-modal-panel .music-lab")).toBeTruthy();
    expect(document.querySelector(".explainer-modal-panel .music-lab").textContent).toMatch(/Hear a pulse become metre/);
    expect(document.querySelector(".explainer-modal-body > .card:not(.music-lab)")).toBeNull();
  });

  it("links answer feedback to a lab without awarding lab mastery", () => {
    drill(instance, "g3-compound", "rhythm.metre.simple-compound");
    answerCurrent();
    const button = [...document.querySelectorAll(".reveal .dig-deeper")].at(-1);
    expect(button).toBeTruthy();
    expect(button.textContent).toMatch(/Try lab: Hear a pulse become metre/);
    expect(instance.store.get().labNotes).toEqual({});
  });
});
