// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText } from "./app-harness.js";
import { readyPiano } from "./stand-in.js";

const { quizResume, auralTest, audioInput } = globalThis.MTT;
const RESUME_KEY = quizResume.AURAL_TEST_KEY;
const START = { stateVersion: 3, srs: {}, settings: { grade: 1, gradeChosen: true, sound: true } };

const main = () => document.getElementById("main");
const heading = () => main().querySelector("h1").textContent;
const button = (re) => {
  const b = buttonByText(re);
  if (!b) throw new Error(`No button ${re}`);
  return b;
};
const playBtn = () => [...main().querySelectorAll(".aural-test-play button")].find((b) => /Play/.test(b.textContent));

// Answers every question on the screen: the first choice, or a self-report.
function answerScreen() {
  main().querySelectorAll(".aural-test-item").forEach((item) => {
    const pick = item.querySelector(".mock-choice") || item.querySelector(".aural-test-self .choice") || item.querySelector(".describe-value");
    if (pick) pick.click();
  });
}
function next() { button(/^Next →$|^Finish the tests$/).click(); }
// Moves on from the screen, answered or not.
function skip() {
  next();
  const yes = buttonByText(/^Yes, (move on|finish)$/);
  if (yes) yes.click();
}
function toTask(re) {
  for (let guard = 0; guard < 20 && !re.test(heading()); guard++) skip();
  expect(heading()).toMatch(re);
}
function expectNothingRevealed() {
  expect(main().querySelectorAll(".choice.correct, .choice.wrong, .feedback, .why-line, .mock-item, .finish-card, .seq-compare")).toHaveLength(0);
  ["✓", "✗", "Not quite", "Distinction", "Merit", "Pass", "/ 18"].forEach((t) => expect(main().textContent).not.toContain(t));
}

let inst;
function boot(state) {
  inst = bootApp({ seed: "aural-test-dom", state: state || START, now: () => 1_000_000_000_000 });
  return inst;
}
function start() {
  inst.router.navigate("aural-test");
  button(/^Start the tests$/).click();
}

// Reloads the page and carries on with the saved sitting.
function reload(grade) {
  const kept = localStorage.getItem(RESUME_KEY);
  boot(withGrade(grade));
  localStorage.setItem(RESUME_KEY, kept);
  inst.router.navigate("aural-test", { resume: true });
}

const withGrade = (grade) => Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade }) });
const saved = () => JSON.parse(localStorage.getItem(RESUME_KEY));

// A microphone that opens, or fails with `failure` (a DOMException name).
function fakeMic(failure) {
  vi.spyOn(audioInput, "isAvailable").mockReturnValue(true);
  vi.spyOn(audioInput, "probe").mockImplementation(async () => (failure ? new DOMException("No", failure) : null));
}
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { localStorage.removeItem(RESUME_KEY); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); localStorage.removeItem(RESUME_KEY); });

describe("DOM - aural test simulation", () => {
  it("is set apart from Aural practice, and lists the chosen grade's tests", () => {
    boot();
    inst.router.navigate("aural-test");
    expect(heading()).toBe("Aural tests");
    const help = main().querySelector(".mock-start .help-fold");
    expect(help.open).toBe(false);
    expect(help.textContent).toMatch(/different from practice[\s\S]*never changes your Aural practice/);
    expect(button(/^Start the tests$/).closest("details")).toBeNull();
    const grade1 = main().querySelector('.mock-grades button[aria-pressed="true"]');
    expect(grade1.textContent).toBe("1");
    expect(main().querySelectorAll(".aural-test-list li")).toHaveLength(4);
    button(/^Initial$/).click();
    expect(main().textContent).toMatch(/Initial Grade: 4 tests/);
    button(/^8$/).click();
    expect(main().textContent).toMatch(/a second attempt if needed/);
  });

  it("plays the music only as often as allowed, with one further hearing on request", () => {
    boot();
    start();
    toTask(/^Say where the note changed$/);
    expect(main().querySelector(".aural-test-plays").textContent).toBe("Played twice, one more hearing if needed.");
    expect(main().textContent).toMatch(/2 playings left/);
    expect(button(/^Ask to hear it again$/).hidden).toBe(true);
    playBtn().click();
    expect(playBtn().disabled).toBe(true);
    expect(main().textContent).toMatch(/No playings left/);
    const again = button(/^Ask to hear it again$/);
    expect(again.hidden).toBe(false);
    again.click();
    expect(main().textContent).toMatch(/2 playings left/);
    expect(playBtn().disabled).toBe(false);
    playBtn().click();
    expect(playBtn().disabled).toBe(true);
    expect(again.hidden).toBe(true);
    expect(saved().chances[2][0]).toMatchObject({ plays: 4, again: true });
  });

  it("says how often the music plays in the same words on the landing page and in the test", () => {
    [1, 5, 6].forEach((grade) => {
      boot(withGrade(grade));
      inst.router.navigate("aural-test");
      const listed = [...main().querySelectorAll(".aural-test-list li")].map((li) => li.textContent).join(" ");
      button(/^Start the tests$/).click();
      for (let guard = 0; guard < 20 && !main().querySelector(".mock-review"); guard++) {
        const said = main().querySelector(".aural-test-plays").textContent.replace(/^This question is /, "").replace(/\.$/, "");
        expect(listed.toLowerCase()).toContain(`${heading()} (${said.charAt(0).toLowerCase()}${said.slice(1)}`.toLowerCase());
        skip();
      }
    });
    boot(withGrade(5));
    inst.router.navigate("aural-test");
    expect(main().textContent).toMatch(/Sing or play the melody back \(played twice, played again for a second attempt if needed\)/);
    boot(withGrade(1));
    start();
    toTask(/^Answer questions on two features$/);
    expect(main().querySelector(".aural-test-plays").textContent).toBe("Played once.");
    expect(main().textContent).toMatch(/1 playing left/);
  });

  it("checks the microphone before anything plays, and can go on without it", async () => {
    fakeMic("NotFoundError");
    boot(withGrade(5));
    inst.router.navigate("aural-test");
    button(/^Start the tests$/).click();
    await settle();
    expect(heading()).toBe("Aural tests");
    expect(main().textContent).toMatch(/No microphone was found/);
    button(/^Start without the microphone$/).click();
    expect(heading()).toBe("Sing or play the melody back");
    expect(saved().mic).toBe(false);
    expect(buttonByText(/Hear & respond/)).toBeUndefined();
    expect(main().querySelector(".aural-test-self").open).toBe(true);
    expect(main().textContent).toMatch(/2 playings left/);
    playBtn().click();
    expect(main().textContent).toMatch(/1 playing left/);
    playBtn().click();
    expect(main().textContent).toMatch(/No playings left/);
  });

  it("plays a sung part's music only through its answer, and spends none when the microphone fails", async () => {
    fakeMic(null);
    boot(withGrade(5));
    inst.router.navigate("aural-test");
    button(/^Start the tests$/).click();
    await settle();
    expect(heading()).toBe("Sing or play the melody back");
    expect(saved().mic).toBe(true);
    expect(playBtn()).toBeUndefined();
    expect(main().querySelectorAll(".mic-start-btn")).toHaveLength(1);
    expect(main().textContent).toMatch(/The music plays when you start your answer, then your answer is taken/);

    audioInput.probe.mockImplementation(async () => new DOMException("No", "NotAllowedError"));
    button(/Hear & respond/).click();
    await settle();
    await settle();
    expect(saved().chances[0][0].plays).toBe(0);
    expect(saved().mic).toBe(false);
    expect(main().textContent).toMatch(/blocked the microphone/);
    expect(main().textContent).toMatch(/2 playings left/);
    expect(main().querySelector(".aural-test-self").open).toBe(true);
  });

  it("asks before moving on from a question left unanswered", () => {
    boot();
    start();
    toTask(/^Say the time$/);
    next();
    expect(heading()).toBe("Say the time");
    expect(main().querySelector(".mock-confirm").textContent).toMatch(/Move on without answering\?/);
    button(/^Stay$/).click();
    expect(main().querySelector(".mock-confirm")).toBeNull();
    next();
    button(/^Yes, move on$/).click();
    expect(heading()).not.toBe("Say the time");
    answerScreen();
    const at = heading();
    next();
    expect(heading()).not.toBe(at);
    expect(main().querySelector(".mock-confirm")).toBeNull();
  });

  it("gives a total that is the sum of the tests' marks, unanswered tests earning nothing", () => {
    boot();
    start();
    for (let guard = 0; guard < 20 && !main().querySelector(".mock-review"); guard++) {
      if (/^Test [AB]/.test(main().querySelector(".eyebrow").textContent)) answerScreen();
      skip();
    }
    const rows = [...main().querySelectorAll(".breakdown-row .breakdown-score")].map((e) => e.textContent.split("/").map(Number));
    expect(rows).toHaveLength(4);
    rows.forEach(([, outOf]) => expect(outOf).toBe(4.5));
    expect(rows.slice(2)).toEqual([[0, 4.5], [0, 4.5]]);
    const mark = Number(main().querySelector(".finish-score b").textContent);
    expect(rows.reduce((n, [m]) => n + m, 0)).toBe(mark);
    expect(rows.reduce((n, [, o]) => n + o, 0)).toBe(18);
  });

  // Sits the grade 1 tests as far as the echoes, and sings the first of the three phrases.
  async function singFirstPhrase() {
    fakeMic(null);
    let hear = null;
    vi.spyOn(audioInput, "startPitchDetection").mockImplementation(async (cb) => { hear = cb; return () => {}; });
    boot();
    inst.router.navigate("aural-test");
    button(/^Start the tests$/).click();
    await settle();
    toTask(/^Sing back three phrases$/);
    const { tests } = inst.ctx.content.auralExam.build(1, saved().seed);
    const phrase = tests[1].parts[0].items[0].micTask.phrases[0];
    vi.useFakeTimers();
    button(/Hear & respond/).click();
    for (let waited = 0; !hear && waited < 30; waited++) await vi.advanceTimersByTimeAsync(1000);
    phrase.targets.forEach((t) => { for (let i = 0; i < 6; i++) hear({ midi: t.midi, cents: 0, clarity: 0.95 }); });
    for (let i = 0; i < 18; i++) hear({ midi: null, cents: 0, clarity: 0 });
    vi.useRealTimers();
    expect(main().textContent).toMatch(/Phrase 2 of 3/);
  }

  it("keeps the credit for the phrases sung when a set of echoes is left part-way", async () => {
    await singFirstPhrase();
    const r = saved().responses[1][0][0];
    expect(r.credit).toBeGreaterThan(0);
    expect(r.credit).toBeLessThanOrEqual(1 / 3 + 1e-9);
    expect(r.given).toMatch(/Phrase 2: not sung; Phrase 3: not sung/);
    next();
    expect(heading()).not.toBe("Sing back three phrases");
  });

  it("goes on through a set of echoes, and takes a self-report, when the microphone fails part-way", async () => {
    await singFirstPhrase();
    audioInput.probe.mockImplementation(async () => new DOMException("No", "NotAllowedError"));
    button(/Hear & respond/).click();
    await settle();
    await settle();
    const self = main().querySelector(".aural-test-self");
    expect(main().textContent).not.toMatch(/Your answer here is recorded/);
    expect(main().textContent).toMatch(/Phrase 2 of 3/);
    expect(self.open && !self.hidden).toBe(true);
    button(/^Phrase 3 of 3/).click();
    expect(button(/Hear & practise/).disabled).toBe(false);
    self.querySelector(".choice").click();
    expect(saved().responses[1][0][0]).toMatchObject({ self: true });
    expect(saved().responses[1][0][0].sung).toBeUndefined();
    expect(main().textContent).toMatch(/Answer recorded/);
  });

  it("takes a set of echoes up at the next phrase after a reload", async () => {
    await singFirstPhrase();
    const { credit } = saved().responses[1][0][0];
    reload(1);
    await settle();
    expect(heading()).toBe("Sing back three phrases");
    expect(main().textContent).toMatch(/Phrase 2 of 3/);
    expect(saved().responses[1][0][0].credit).toBe(credit);
  });

  it("says nothing about an answer until the end", () => {
    boot();
    start();
    for (let guard = 0; guard < 20 && !buttonByText(/^Finish the tests$/); guard++) {
      answerScreen();
      expectNothingRevealed();
      next();
    }
    answerScreen();
    expectNothingRevealed();
  });

  it("carries on after a reload with spent hearings still spent", () => {
    boot();
    start();
    toTask(/^Say where the note changed$/);
    playBtn().click();
    reload(1);
    expect(heading()).toBe("Say where the note changed");
    expect(playBtn().disabled).toBe(true);
    expect(main().textContent).toMatch(/No playings left/);
  });

  it("offers the saved sitting on the Exams page", () => {
    boot();
    start();
    skip();
    inst.router.navigate("exams");
    expect(main().textContent).toMatch(/Carry on your aural tests/);
    button(/^Carry on$/).click();
    expect(heading()).toBe("Say the time");
  });

  it("marks at the end, out of 18, and keeps the result apart from training", () => {
    boot();
    start();
    for (let guard = 0; guard < 20 && !main().querySelector(".mock-review"); guard++) {
      answerScreen();
      next();
    }
    expect(main().querySelector(".finish-score").textContent).toMatch(/\/ 18/);
    expect(heading()).toMatch(/^Grade 1 aural: /);
    expect(main().textContent).toMatch(/An estimate only/);
    const s = inst.ctx.store.get();
    expect(s.auralTests).toHaveLength(1);
    expect(s.srs).toEqual({});
    expect(s.totalAnswered || 0).toBe(0);
    expect(auralTest.BANDS.map((b) => b.name)).toContain(s.auralTests[0].band);
    expect(localStorage.getItem(RESUME_KEY)).toBeNull();
    button(/^Aural tests$/).click();
    expect(main().textContent).toMatch(/Past results/);
    button(/^Review$/).click();
    const items = [...main().querySelectorAll(".mock-item")];
    expect(items.length).toBe(s.auralTests[0].items.length);
    // Each playing first cuts off any other.
    const cancel = vi.spyOn(inst.ctx.audio, "cancel");
    items.forEach((item) => {
      expect(item.querySelector(".why-line").textContent).not.toBe("");
      const hear = [...item.querySelectorAll(".audio-btn")];
      expect(hear.length).toBeGreaterThan(0);
      cancel.mockClear();
      hear.forEach((b) => b.click());
      expect(cancel).toHaveBeenCalledTimes(hear.length);
    });
  });

  it("draws a line read in the bass clef as it was sung, later on too", () => {
    boot(withGrade(4));
    start();
    toTask(/^Sing the notes$/);
    main().querySelector('.clef-picker button[data-clef="bass"]').click();
    main().querySelector(".aural-test-self .choice").click();
    for (let guard = 0; guard < 20 && !main().querySelector(".mock-review"); guard++) skip();
    boot(inst.ctx.store.get());
    inst.router.navigate("aural-test", { review: 0 });
    expect(main().textContent).not.toContain("have changed");
    const item = [...main().querySelectorAll(".mock-item")].find((x) => /Sing the notes/.test(x.textContent));
    expect(item.querySelector(".mock-item-prompt .staff").getAttribute("aria-label")).toMatch(/bass clef/i);
    expect(item.querySelector(".audio-btn")).not.toBeNull();
  });

  it("shows only the answers of a past result whose questions have changed", () => {
    boot();
    start();
    for (let guard = 0; guard < 20 && !main().querySelector(".mock-review"); guard++) skip();
    const state = inst.ctx.store.get();
    state.auralTests[0].questions += 1;
    boot(state);
    inst.router.navigate("aural-test", { review: 0 });
    expect(main().textContent).toContain("The questions have changed since these tests were sat");
    expect(main().querySelectorAll(".mock-item")).toHaveLength(state.auralTests[0].items.length);
    expect(main().querySelectorAll(".mock-item .audio-btn, .mock-item .why-line")).toHaveLength(0);
  });

  it("marks a sitting saved after its last part when it is carried on", () => {
    boot();
    start();
    const saved = JSON.parse(localStorage.getItem(RESUME_KEY));
    saved.at = main().querySelector(".mock-bar .muted").textContent.match(/of (\d+)/)[1] * 1;
    boot();
    localStorage.setItem(RESUME_KEY, JSON.stringify(saved));
    inst.router.navigate("aural-test", { resume: true });
    expect(main().querySelector(".mock-review")).not.toBeNull();
    expect(inst.ctx.store.get().auralTests).toHaveLength(1);
  });

  it("takes Grade 4 feature answers by category, unmarked, and keeps them through a reload", () => {
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 4 }) }));
    start();
    toTask(/^Answer questions on two features$/);
    expect(main().querySelectorAll(".describe-cat")).toHaveLength(2);
    const chip = main().querySelector(".describe-cat .describe-value");
    chip.click();
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(main().querySelector(".describe-mark, .describe-model")).toBeNull();
    const saved = localStorage.getItem(RESUME_KEY);
    expect(JSON.parse(saved).responses[2][0][0].picks).toBeTruthy();
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 4 }) }));
    localStorage.setItem(RESUME_KEY, saved);
    inst.router.navigate("aural-test", { resume: true });
    expect(main().querySelector(".describe-cat .describe-value").getAttribute("aria-pressed")).toBe("true");
  });

  it("offers a second attempt at a sung answer, once", () => {
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 4 }) }));
    start();
    expect(heading()).toBe("Sing or play the melody back");
    main().querySelector(".aural-test-self .choice").click();
    expect(main().textContent).toMatch(/Answer recorded/);
    button(/^Ask for a second attempt$/).click();
    expect(main().textContent).not.toMatch(/Answer recorded/);
    main().querySelector(".aural-test-self .choice").click();
    expect(buttonByText(/^Ask for a second attempt$/)).toBeUndefined();
    const saved = JSON.parse(localStorage.getItem(RESUME_KEY));
    expect(saved.chances[0][0].again).toBe(true);
  });

  it.each([4, 5, 6, 7, 8])("plays the phrase once more for a second attempt at Grade %i", (grade) => {
    const { audio } = globalThis.MTT;
    boot(withGrade(grade));
    start();
    vi.spyOn(audio, "after").mockImplementation((fn) => { fn(); });
    let hearings = 0;
    vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => { hearings++; });
    // Only the lead-in's events carry a loudness.
    vi.spyOn(audio, "events").mockImplementation((list) => { if (list[0].vel == null) hearings++; });
    playBtn().click();
    playBtn().click();
    expect(hearings).toBe(2);
    expect(playBtn().disabled).toBe(true);
    main().querySelector(".aural-test-self .choice").click();
    button(/^Ask for a second attempt$/).click();
    expect(main().textContent).toMatch(/1 playing left/);
    playBtn().click();
    expect(hearings).toBe(3);
    expect(playBtn().disabled).toBe(true);
  });

  it.each([
    [4, /^Sing or play the melody back$/, /Hear & play it back/],
    [5, /^Sing or play the melody back$/, /Hear & play it back/],
    [6, /^Sing or play the upper part back$/, /Hear & play it back/],
    [7, /^Sing or play the lower part back$/, /Hear & play it back/],
    [8, /^Sing or play the lowest part back$/, /Hear & play it back/],
    [6, /^Clap the rhythm of an extract$/, /tap it on the piano/],
  ])("listens to the piano at once when no playing is left (Grade %i, %s)", async (grade, task, answer) => {
    boot(withGrade(grade));
    start();
    toTask(task);
    vi.useFakeTimers();
    const statuses = () => [...main().querySelectorAll(".mic-status")].map((e) => e.textContent).join(" ");
    button(answer).click();
    await vi.advanceTimersByTimeAsync(10);
    expect(statuses()).toMatch(/Listen carefully/);
    reload(grade);
    expect(main().textContent).toMatch(/No playings left/);
    button(answer).click();
    await vi.advanceTimersByTimeAsync(10);
    expect(statuses()).toMatch(/Play the phrase|Tap the rhythm/);
  });

  it("keeps a playing for every echo in a set, however often one is started", async () => {
    const { audio } = globalThis.MTT;
    boot();
    start();
    toTask(/^Sing back three phrases$/);
    vi.useFakeTimers();
    const sounded = vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => {});
    vi.spyOn(audio, "after").mockImplementation((fn) => { fn(); });
    for (let phrase = 1; phrase <= 3; phrase++) {
      for (let k = 0; k < 2; k++) {
        button(/Hear & practise it on the piano|Hear & play it back/).click();
        await vi.advanceTimersByTimeAsync(40000);
      }
      expect(sounded).toHaveBeenCalledTimes(phrase);
      if (phrase < 3) button(new RegExp(`Phrase ${phrase + 1} of 3`)).click();
    }
  });

  it("opens the microphone at once when no playing is left", async () => {
    fakeMic(null);
    const listen = vi.spyOn(audioInput, "startPitchDetection").mockImplementation(async () => () => {});
    boot(withGrade(4));
    inst.router.navigate("aural-test");
    button(/^Start the tests$/).click();
    await settle();
    vi.useFakeTimers();
    button(/Hear & respond/).click();
    await vi.advanceTimersByTimeAsync(10);
    expect(listen).not.toHaveBeenCalled();
    reload(4);
    expect(main().textContent).toMatch(/No playings left/);
    button(/Hear & respond/).click();
    await vi.advanceTimersByTimeAsync(10);
    expect(listen).toHaveBeenCalledTimes(1);
  });

  it("keeps the clef a line was sung in across a reload", () => {
    boot(withGrade(4));
    start();
    toTask(/^Sing the notes$/);
    main().querySelector('.clef-picker button[data-clef="bass"]').click();
    button(/couldn't manage it/).click();
    reload(4);
    for (let guard = 0; guard < 20 && !main().querySelector(".mock-review"); guard++) skip();
    const items = inst.ctx.store.get().auralTests[0].items;
    expect(items.find((it) => it.objectiveId === "aural-pitch.sight-sing.perform.g4").prompt).toMatch(/Bass clef\b.*Notes:/);
  });

  it("gives the key chord and starting note to prepare with, without using up a playing", () => {
    const { audio } = globalThis.MTT;
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 6 }) }));
    start();
    toTask(/^Sing the melody$/);
    const left = main().querySelector(".aural-test-hearings").textContent;
    const events = vi.spyOn(audio, "events").mockImplementation(() => {});
    button(/Key chord and starting note/).click();
    expect(events.mock.lastCall[0].map((e) => e.notes.length)).toEqual([3, 1]);
    expect(main().querySelector(".aural-test-hearings").textContent).toBe(left);
  });

  it("sounds the sight-singing lead and music in the register of the clef chosen", () => {
    const { audio, music } = globalThis.MTT;
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 6 }) }));
    start();
    toTask(/^Sing the melody$/);
    main().querySelector('.clef-picker button[data-clef="bass"]').click();
    const first = JSON.parse(main().querySelector(".clef-picker .staff").getAttribute("data-staff")).notes[0];
    expect(music.diatonic(first)).toBeLessThanOrEqual(music.diatonic(music.spelled("F", 0, 4)));
    const bassStart = music.spelledToMidi(first);

    const events = [];
    vi.spyOn(audio, "events").mockImplementation((list) => { events.push(...list); });
    vi.spyOn(audio, "after").mockImplementation((fn) => { fn(); });
    const note = vi.spyOn(audio, "note").mockImplementation(() => {});
    const part = vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => {});
    playBtn().click();

    const [chord, startNote] = events;
    expect(startNote.notes).toEqual([bassStart]);
    expect(note).not.toHaveBeenCalled();
    expect(Math.min(...part.mock.lastCall[0])).toBeLessThan(bassStart);
    expect(chord.notes[0]).toBeLessThanOrEqual(bassStart + 7);
    expect(chord.notes[0]).toBeGreaterThan(bassStart - 12);
  });
});

describe("DOM - aural tests while music is sounding", () => {
  let restorePiano;
  beforeEach(() => {
    vi.useFakeTimers();
    restorePiano = readyPiano();
  });
  afterEach(() => restorePiano());

  it("cannot spend a second hearing until the first has ended", async () => {
    boot();
    start();
    toTask(/^Say where the note changed$/);
    const playsLeft = () => main().querySelector(".aural-test-hearings").textContent;
    const before = playsLeft();
    playBtn().click();
    const during = playsLeft();
    expect(during).not.toBe(before);
    expect(playBtn().disabled).toBe(true);
    expect(playBtn().textContent).toBe("▶ Playing…");
    playBtn().click();
    expect(playsLeft()).toBe(during);
    await vi.advanceTimersByTimeAsync(60000);
    expect(playBtn().textContent).toBe("▶ Play");
  });

  it("cannot cut a sung part's music short by starting to sing during the piano's turn", async () => {
    fakeMic();
    boot(withGrade(4));
    start();
    await vi.advanceTimersByTimeAsync(0);
    toTask(/^Sing or play the melody back$/);
    const sing = () => main().querySelector(".mic-start-btn");
    expect(sing().disabled).toBe(false);
    button(/Hear & play it back/).click();
    await vi.advanceTimersByTimeAsync(10);
    expect(globalThis.MTT.audio.isPlaying()).toBe(true);
    expect(sing().disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(20000);
    expect(globalThis.MTT.audio.isPlaying()).toBe(false);
    expect(sing().disabled).toBe(false);
  });
  describe.each([4, 5, 6, 7, 8])("Grade %i sight-singing", (grade) => {
    const sing = () => main().querySelector(".mic-start-btn");
    beforeEach(async () => {
      fakeMic();
      vi.spyOn(audioInput, "startPitchDetection").mockImplementation(async () => () => {});
      boot(withGrade(grade));
      start();
      await vi.advanceTimersByTimeAsync(0);
      for (let guard = 0; guard < 20 && !/Start singing/.test(sing() ? sing().textContent : ""); guard++) skip();
    });

    it("plays its music out before the answer can start", async () => {
      playBtn().click();
      expect(sing().disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(60000);
      expect(sing().disabled).toBe(false);
    });

    it("cannot play its music over an answer", async () => {
      expect(playBtn().disabled).toBe(false);
      sing().click();
      await vi.advanceTimersByTimeAsync(10);
      expect(playBtn().disabled).toBe(true);
    });
  });

  it("holds the piano's turn too while the music plays, without a microphone", async () => {
    boot(withGrade(4));
    start();
    toTask(/^Sing or play the melody back$/);
    const piano = button(/Hear & play it back/);
    playBtn().click();
    expect(piano.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(30000);
    expect(piano.disabled).toBe(false);
  });
});
