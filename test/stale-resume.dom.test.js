// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { answerCurrent, bootApp, buttonByText } from "./app-harness.js";
import excerpts from "../src/content/aural/excerpts.js";

const { auralTest, content, mock, quizResume, fingerprint, session, storage, rng } = globalThis.MTT;
const NOW = 1_700_000_000_000;
const STATE = { stateVersion: 3, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false } };

const main = () => document.getElementById("main");
const click = (re) => buttonByText(re).click();

let inst;
// Boots again as a reload would, with the unfinished session it left behind.
function boot(kept) {
  inst = bootApp({ seed: "stale", state: inst ? inst.store.get() : STATE, now: () => NOW });
  if (kept) localStorage.setItem(kept.key, kept.text);
}
const keep = (key) => ({ key, text: localStorage.getItem(key) });

// The three kinds of session that are stored as a seed: how each is left with
// an answer given, where it is picked up, and how to build other questions
// from the same seed, as an app update would.
const KINDS = [
  {
    name: "a mock paper",
    key: quizResume.MOCK_KEY,
    leave() {
      inst.router.navigate("mock");
      click(/^Start the paper$/);
      while (!main().querySelector(".mock-choice")) click(/^Next →$/);
      main().querySelector(".mock-choice").click();
    },
    carryOn: () => inst.router.navigate("mock", { resume: true }),
    sitting: ".mock-sitting",
    update() {
      const build = mock.paper;
      vi.spyOn(mock, "paper").mockImplementation((c, grade, seed) => ({ ...build(c, grade, seed + 1), seed }));
    },
  },
  {
    name: "an aural test",
    key: quizResume.AURAL_TEST_KEY,
    leave() {
      inst.router.navigate("aural-test");
      click(/^Start the tests$/);
      main().querySelector(".aural-test-self .choice").click();
    },
    carryOn: () => inst.router.navigate("aural-test", { resume: true }),
    sitting: ".aural-test-sitting",
    update() {
      const exam = content.auralExam;
      const build = exam.build;
      vi.spyOn(exam, "build").mockImplementation((grade, seed) => ({ ...build(grade, seed + 1), seed }));
    },
  },
  {
    name: "a practice session",
    key: quizResume.KEY,
    leave() {
      inst.router.navigate("quiz");
      answerCurrent();
    },
    carryOn: () => inst.router.navigate("quiz", { resume: true }),
    sitting: ".quiz-prompt",
    update() {
      const build = session.build;
      vi.spyOn(session, "build").mockImplementation((opts) => build({ ...opts, rng: rng.create(opts.rng.seed + 1) }));
    },
  },
];

afterEach(() => {
  vi.restoreAllMocks();
  KINDS.forEach((k) => localStorage.removeItem(k.key));
  inst = null;
});

describe.each(KINDS)("DOM - carrying on $name", (kind) => {
  function left() {
    boot();
    kind.leave();
    return keep(kind.key);
  }

  it("goes on when its seed builds the same questions", () => {
    boot(left());
    kind.carryOn();
    expect(main().querySelector(kind.sitting)).not.toBeNull();
    expect(main().textContent).not.toContain("can't be carried on");
  });

  it("says why it cannot when the seed builds others, and drops the old answers", () => {
    const kept = left();
    kind.update();
    boot(kept);
    kind.carryOn();
    expect(main().querySelector(kind.sitting)).toBeNull();
    expect(main().textContent).toMatch(/can't be carried on.*questions have changed.*app was updated/s);
    expect(localStorage.getItem(kind.key)).toBeNull();
    expect(inst.store.get().mocks).toHaveLength(0);
    expect(inst.store.get().auralTests).toHaveLength(0);
  });

  it("drops one saved without a fingerprint", () => {
    const kept = left();
    const { questions, ...rest } = JSON.parse(kept.text);
    expect(questions).toBeTypeOf("number");
    boot({ key: kind.key, text: JSON.stringify(rest) });
    kind.carryOn();
    expect(main().querySelector(kind.sitting)).toBeNull();
  });

  it("keeps it for later when the music has not loaded", () => {
    const kept = left();
    boot(kept);
    kind.update();
    vi.spyOn(excerpts, "failed").mockReturnValue(true);
    kind.carryOn();
    expect(main().querySelector(kind.sitting)).toBeNull();
    expect(main().textContent).toMatch(/music could not be loaded/);
    expect(localStorage.getItem(kind.key)).toBe(kept.text);
    expect(buttonByText(/^Start a new session$/)).toBeUndefined();
    vi.restoreAllMocks();
    kind.carryOn();
    expect(main().querySelector(kind.sitting)).not.toBeNull();
  });
});

describe("DOM - carrying on a drill", () => {
  it("explains when what it drilled is gone, and starts nothing in its place", () => {
    boot();
    inst.router.navigate("quiz", { single: content.grades[0].topics[0] });
    answerCurrent();
    const kept = keep(quizResume.KEY);
    vi.spyOn(session, "unitFor").mockReturnValue(null);
    boot(kept);
    inst.router.navigate("quiz", { resume: true });
    expect(main().textContent).toContain("can't be carried on");
    expect(buttonByText(/^Start a new session$/)).toBeUndefined();
    expect(buttonByText(/^Back home$/)).toBeTruthy();
  });
});

describe("DOM - aural tests whose music has not loaded", () => {
  it("keep their place and say so, when the tests cannot be built at all", () => {
    boot();
    inst.store.chooseGrade(5);
    KINDS[1].leave();
    const kept = keep(quizResume.AURAL_TEST_KEY);
    vi.spyOn(content.auralExam, "build").mockImplementation(() => { throw new Error("No piece"); });
    vi.spyOn(excerpts, "failed").mockReturnValue(true);
    boot(kept);
    KINDS[1].carryOn();
    expect(main().textContent).toMatch(/can't be carried on.*music could not be loaded/s);
    expect(main().textContent).toContain("Grade 5 needs music that could not be loaded");
    expect(buttonByText(/^Start the tests$/).disabled).toBe(true);
    expect(localStorage.getItem(kept.key)).toBe(kept.text);
  });
});

describe("question fingerprints", () => {
  const written = { prompt: "Name it", choices: ["a", "b"], answer: "a", explanation: "Because.", meta: { objectiveId: "x.g1", strand: "keys" } };
  const of = (q, over) => fingerprint.of([{ ...q, ...over }]);

  it("notice anything the learner sees or answers", () => {
    const base = of(written);
    const extract = (prompt) => ({ extract: { parts: [{ prompt, choices: ["a", "b"], answer: "a" }] } });
    const changes = [{ prompt: "Name this" }, { choices: ["b", "a"] }, { answer: "b" }, { buildTask: { clef: "bass" } }, extract("One"), extract("Two")];
    const seen = [base, ...changes.map((c) => of(written, c))];
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("ignore the wording of an explanation", () => {
    expect(of(written, { explanation: "Reworded." })).toBe(of(written));
  });

  it("notice an aural test's parts being arranged or played differently", () => {
    const part = (over) => ({ items: [written], plays: 1, together: false, again: null, ...over });
    const test = (parts) => fingerprint.of(auralTest.questionsOf([{ id: "A", parts }]));
    const seen = [[part(), part()], [part({ items: [written, written] })], [part(), part({ plays: 2 })], [part(), part({ again: "replay" })]].map(test);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("agree each time the same seed is built, at every grade", () => {
    const papers = () => mock.grades(content).map((g) => fingerprint.of(mock.questionsOf(mock.paper(content, g, 7))));
    const auralTests = () => content.auralExam.grades()
      .map((g) => fingerprint.of(auralTest.questionsOf(content.auralExam.build(g, 7).tests)));
    expect(papers()).toEqual(papers());
    expect(auralTests()).toEqual(auralTests());
  });

  it("keep a finished paper's answers off a changed question that has the same answer", () => {
    const p = mock.paper(content, 1, 7);
    const rec = storage.normalizeMock(mock.record(p, [], { startedAt: 1, finishedAt: 2, limitMin: 0 }));
    expect(mock.matches(p, rec)).toBe(true);
    const items = p.items.map((it, i) => (i ? it : { ...it, q: { ...it.q, prompt: "Another question" } }));
    expect(mock.matches({ ...p, items }, rec)).toBe(false);
    expect(mock.matches({ ...p, items }, { ...rec, questions: null })).toBe(true);
  });
});
