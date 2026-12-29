// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import answerModes from "../src/ui/quiz/answer-modes.js";
import { bootApp, buttonByText, finishSession, main } from "./app-harness.js";

const OBJECTIVE = "analysis.extract.g1";
const { music: M, notation: N } = globalThis.MTT;

const PARTS = [
  { prompt: "Which key is this melody in?", choices: ["C major", "G major", "F major"], answer: "G major", explanation: "One sharp." },
  { prompt: "Name the first note of bar 2.", choices: ["E", "F♯", "D"], answer: "F♯", explanation: "From the key signature." },
  { prompt: "Is the curved line a tie or a slur?", choices: ["a tie", "a slur"], answer: "a tie", explanation: "Same pitch." },
];

let asked = PARTS;
let credit;
const sound = vi.fn();

function extractTopic() {
  return {
    id: "extract-test",
    grade: 1,
    title: "Extract test",
    questions: () => ({
      prompt: "Read this melody, then answer the questions about it.",
      extract: { parts: asked.map((p) => Object.assign({}, p)), credit },
      audio: sound,
      meta: { objectiveId: OBJECTIVE, taskKind: "analyse", strand: "notation", difficulty: 1 },
    }),
  };
}

const enabledChoices = () => [...main().querySelectorAll(".extract-part .choice:not(:disabled)")];
const pick = (text) => enabledChoices().find((b) => b._choice === text).click();
const place = () => main().querySelector(".progress-count").textContent;
const tabs = () => [...main().querySelectorAll("[role=tab]")];
const spoken = () => vi.waitFor(() => {
  const text = document.getElementById("a11y-live").textContent;
  expect(text).not.toBe("");
  return text;
});
const nextPart = () => main().querySelector(".extract-next:not(:disabled)").click();

let instance;
beforeEach(() => {
  instance = bootApp({ seed: "extract-dom", state: { stateVersion: 4, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false } } });
  instance.router.navigate("quiz", { single: extractTopic() });
});

describe("DOM - extract sets", () => {
  it("asks one part at a time beside the extract", () => {
    expect(main().querySelector(".quiz-prompt").textContent).toContain("Read this melody");
    expect(main().querySelectorAll(".extract-part")).toHaveLength(1);
    expect(place()).toBe("Question 1 of 1, part 1 of 3");
    expect(enabledChoices().map((b) => b._choice)).toEqual(["C major", "G major", "F major"]);
  });

  it("marks each part as it is answered, before the set is scored", () => {
    pick("C major");
    const feedback = main().querySelector(".extract-feedback");
    expect(feedback.classList.contains("bad")).toBe(true);
    expect(feedback.textContent).toContain("G major");
    expect(feedback.textContent).toContain("One sharp.");
    expect(main().querySelector(".reveal")).toBeNull();
    nextPart();
    expect(main().querySelectorAll(".extract-part")).toHaveLength(1);
    expect(place()).toBe("Question 1 of 1, part 2 of 3");
    expect(document.activeElement).toBe(main().querySelector(".extract-ask"));
    expect(document.activeElement.textContent).toBe(PARTS[1].prompt);
  });

  it("answers the current part from the number keys", () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
    expect(main().querySelector(".extract-feedback").classList.contains("good")).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    expect(main().querySelectorAll(".extract-feedback")).toHaveLength(1);
  });

  it("scores a set with every part right as correct", () => {
    pick("G major"); nextPart();
    pick("F♯"); nextPart();
    pick("a tie");
    const reveal = main().querySelector(".reveal");
    expect(reveal.classList.contains("good")).toBe(true);
    expect(reveal.textContent).toBe("✓ All 3 right");
    const card = instance.ctx.store.cardFor(OBJECTIVE);
    expect(card.earned).toBeCloseTo(1);
  });

  it("scores a part-right set as a miss with partial credit and logs every part", () => {
    pick("G major"); nextPart();
    pick("E"); nextPart();
    main().querySelector(".extract-part .idk-btn").click();
    const reveal = main().querySelector(".reveal");
    expect(reveal.classList.contains("bad")).toBe(true);
    expect(reveal.textContent).toContain("1 of 3 right");
    expect(instance.ctx.store.cardFor(OBJECTIVE).earned).toBeCloseTo(1 / 3);
    const miss = instance.ctx.store.get().misses[0];
    expect(miss.yourAnswer).toBe("1. G major · 2. E · 3. (said I don't know)");
    expect(miss.correctAnswer).toBe("1. G major · 2. F♯ · 3. a tie");
  });

  it("goes back over answered parts from numbered tabs, and no further than the next one", () => {
    expect(tabs().map((t) => t.disabled)).toEqual([false, true, true]);
    pick("C major");
    expect(tabs().map((t) => t.disabled)).toEqual([false, false, true]);
    expect(tabs()[0].getAttribute("aria-label")).toBe("Part 1, wrong");
    expect(tabs()[0].textContent).toBe("1✗");
    nextPart();
    tabs()[0].click();
    expect(main().querySelector(".extract-ask").textContent).toBe(PARTS[0].prompt);
    expect(main().querySelector(".extract-feedback").textContent).toContain("One sharp.");
    expect(place()).toContain("part 1 of 3");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
    expect(tabs()[1].getAttribute("aria-label")).toBe("Part 2");
    tabs()[1].click();
    expect(enabledChoices()).toHaveLength(3);
    pick("F♯"); nextPart();
    main().querySelector(".idk-btn").click();
    expect(tabs().map((t) => t.getAttribute("aria-label"))).toEqual(["Part 1, wrong", "Part 2, right", "Part 3, answer shown"]);
    tabs()[1].click();
    expect(main().querySelector(".extract-ask").textContent).toBe(PARTS[1].prompt);
    expect(main().querySelector(".reveal").textContent).toContain("1 of 3 right");
  });

  it("moves between the tabs with the arrow keys", () => {
    pick("G major"); nextPart();
    pick("F♯"); nextPart();
    const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    tabs()[2].focus();
    ["ArrowLeft", "Home", "ArrowLeft", "ArrowRight", "End"].forEach((key, i) => {
      press(key);
      const at = [1, 0, 2, 0, 2][i];
      expect(document.activeElement).toBe(tabs()[at]);
      expect(tabs().map((t) => [t.tabIndex, t.getAttribute("aria-selected")])).toEqual([0, 1, 2].map((k) => (k === at ? [0, "true"] : [-1, "false"])));
      expect(main().querySelector("[role=tabpanel]").getAttribute("aria-labelledby")).toBe(tabs()[at].id);
      expect(main().querySelector(".extract-ask").textContent).toBe(PARTS[at].prompt);
    });
  });

  it("speaks the last part's marking and the set's score once, together", async () => {
    pick("G major"); nextPart();
    pick("F♯"); nextPart();
    document.getElementById("a11y-live").textContent = "";
    pick("a tie");
    expect(await spoken()).toBe("Correct. Same pitch. All 3 right. ");
  });

  it("plays the music only when asked, and offers to turn sound on first", () => {
    const button = (re) => [...main().querySelectorAll(".extract-music button")].find((b) => re.test(b.textContent));
    sound.mockClear();
    expect(main().querySelector(".sound-off-note")).toBeNull();
    button(/Hear it/).click();
    button(/Replay slower/).click();
    expect(sound).not.toHaveBeenCalled();
    expect(main().querySelectorAll(".sound-off-note")).toHaveLength(1);
    expect(main().querySelector(".sound-off-note").textContent).not.toContain("you need it");
    button(/Turn sound on/).click();
    expect(sound).toHaveBeenCalledTimes(1);
    instance.router.navigate("quiz", { single: extractTopic() });
    expect(sound).toHaveBeenCalledTimes(1);
    button(/Hear it/).click();
    expect(sound).toHaveBeenCalledTimes(2);
  });

  it("reviews a missed set question by question, and offers to turn sound on there", () => {
    pick("C major"); nextPart();
    pick("F♯"); nextPart();
    pick("a tie");
    buttonByText(/^Finish$/).click();
    const item = main().querySelector(".miss-review-item");
    item.open = true;
    item.dispatchEvent(new Event("toggle"));
    const lines = [...item.querySelectorAll(".mock-part")].map((n) => n.textContent);
    expect(lines).toHaveLength(3);
    PARTS.forEach((p, k) => {
      expect(lines[k]).toContain(p.prompt);
      expect(lines[k]).toContain(p.explanation);
    });
    expect(lines[0]).toContain("Wrong. Your answer: C major · Answer: G major");
    expect(lines[1]).toContain("Right. Your answer: F♯");
    [...item.querySelectorAll("button")].find((b) => /Hear it/.test(b.textContent)).click();
    expect(item.querySelector(".sound-off-note")).toBeTruthy();
  });

  it("lets the session helpers run a whole session of sets", () => {
    finishSession();
    expect(main().querySelector(".finish-card")).toBeTruthy();
    expect(buttonByText(/Practise again/)).toBeTruthy();
  });
});

describe("DOM - real music in an extract set", () => {
  beforeAll(() => { credit = `<p class="excerpt-credit">A. Composer: A Song.</p>`; });
  afterAll(() => { credit = undefined; });

  it("is credited once, when the last part is answered", () => {
    const credits = () => main().querySelectorAll(".excerpt-credit");
    pick("G major"); nextPart();
    pick("F♯"); nextPart();
    expect(credits()).toHaveLength(0);
    pick("a tie");
    expect(credits()).toHaveLength(1);
    expect(credits()[0].closest(".about-music").textContent).toContain("About this music");
    expect(main().querySelector(".reveal").contains(credits()[0])).toBe(false);
  });
});

describe("DOM - notated choices", () => {
  const bar = (letter) => N.staffHTML({ clef: "treble", notes: [M.spelled(letter, 0, 4), M.spelled(letter, 0, 5)] });
  const STAFF_PART = { prompt: "Which of these sounds the same as bar 1?", choices: [bar("C"), bar("D"), bar("E")], answer: bar("D"), explanation: "Same pitches." };
  beforeAll(() => { asked = [STAFF_PART, PARTS[0]]; });
  afterAll(() => { asked = PARTS; });

  it("draws each choice as a labelled stave, picked by number key", () => {
    const labels = enabledChoices().map((b) => b.querySelector('.staff[role="img"]').getAttribute("aria-label"));
    expect(labels).toEqual(["Treble clef. Notes: C4, C5.", "Treble clef. Notes: D4, D5.", "Treble clef. Notes: E4, E5."]);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    const feedback = main().querySelector(".extract-feedback");
    expect(feedback.classList.contains("bad")).toBe(true);
    expect(feedback.textContent).toContain("the answer is choice 2");
  });

  it("reviews a notated answer as the stave it was", () => {
    pick(bar("C")); nextPart();
    pick("G major");
    buttonByText(/^Finish$/).click();
    const item = main().querySelector(".miss-review-item");
    item.open = true;
    item.dispatchEvent(new Event("toggle"));
    const labels = [...item.querySelector(".mock-part-answer").querySelectorAll(".staff")].map((n) => n.getAttribute("aria-label"));
    expect(labels).toEqual(["Treble clef. Notes: C4, C5.", "Treble clef. Notes: D4, D5."]);
  });

  it("logs a notated answer as its stave's text", () => {
    pick(bar("C")); nextPart();
    pick("G major");
    const miss = instance.ctx.store.get().misses[0];
    expect(miss.yourAnswer).toBe("1. Treble clef. Notes: C4, C5. · 2. G major");
    expect(miss.correctAnswer).toBe("1. Treble clef. Notes: D4, D5. · 2. G major");
  });
});

describe("DOM - naming a printed value", () => {
  const VALUE_PART = { prompt: "What is the value of the rest in bar 2?", choices: ["minim rest", "crotchet rest", "quaver rest"], answer: "crotchet rest", explanation: "" };
  beforeAll(() => { asked = [VALUE_PART, PARTS[0]]; });
  afterAll(() => { asked = PARTS; });

  it("offers names without signs, and shows the sign once answered", () => {
    expect(enabledChoices()).toHaveLength(3);
    expect(main().querySelector(".choices .music-glyph")).toBeNull();
    pick("minim rest");
    expect(main().querySelector(".extract-feedback .music-glyph")).toBeTruthy();
  });

  it("keeps the signs where nothing is printed to match", () => {
    const view = document.createElement("div");
    answerModes.choiceButtons(view, instance.ctx.C, VALUE_PART.choices, () => {});
    expect(view.querySelectorAll(".music-glyph")).toHaveLength(3);
  });
});
