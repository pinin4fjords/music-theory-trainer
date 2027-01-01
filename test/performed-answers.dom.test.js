// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
// Questions answered by singing, tapping and clapping, and the slower replay they offer.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { buttonByText, openPage, openQuestion, testQuestion } from "./app-harness.js";
import { fakeMic, readyPiano } from "./stand-in.js";

const RETURNING = { stateVersion: 4, srs: {}, settings: { grade: 4, gradeChosen: true, sound: true, theme: "system" } };

let instance;
let mic;
beforeEach(() => {
  window.location.hash = "";
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  instance = openPage({ state: RETURNING, seed: "dom-seed" });
});
afterEach(() => {
  vi.useRealTimers();
  if (mic) mic.restore();
});

const audioButton = (re) => [...document.querySelectorAll(".audio-btn")].find((b) => re.test(b.textContent));

describe("DOM - aural echo-sing feedback on a mismatched attempt", () => {
  it("shows the actual note/interval score, not the self-report sentinel as 'the answer'", async () => {
    mic = fakeMic();
    // Fix the generated question so the test knows exactly how many notes to
    // "sing" per phrase. The echo task has three phrases.
    const topic = instance.ctx.content.auralGrades
      .flatMap((ag) => ag.topics).find((t) => t.id === "g1-aural-sing");
    const fixedQuestion = topic.questions(globalThis.MTT.rng.create("fixed-echo"));
    // Multi-echo: each phrase descriptor lives in micTask.phrases[i].
    const targetCount = fixedQuestion.micTask.phrases[0].targets.length;
    const fixedTopic = Object.assign({}, topic, { questions: () => fixedQuestion });

    // Simulate singing one wrong phrase: click start, advance the auto-play
    // delay, feed wrong notes then trailing silence, then click "Score it".
    // Returns the per-phrase score button text so the caller can advance.
    async function singPhrase() {
      vi.useFakeTimers();
      document.querySelector(".mic-start-btn").click();
      await vi.advanceTimersByTimeAsync(15000); // past the lead-in and the phrase, to the open mic
      vi.useRealTimers();

      expect(mic.onPitch).toBeTruthy();
      // F#4 (pitch class 6): G1 phrases only ever use C/D/E (0/2/4), all
      // more than a semitone away, so every note is a guaranteed mismatch.
      for (let i = 0; i < targetCount + 3; i++) mic.onPitch({ midi: 66, cents: 0, exact: 66, clarity: 0.9 });
      // One held note is less than the phrase, so only a long silence ends the take.
      for (let i = 0; i < 63; i++) mic.onPitch({ midi: null, cents: 0, exact: null, clarity: 0 });

      // Click the phrase-level "Score it" button.
      const phraseScoreBtn = [...document.querySelectorAll(".seq-btn-row button")]
        .find((b) => /Score it/.test(b.textContent));
      expect(phraseScoreBtn).toBeTruthy();
      phraseScoreBtn.click();
    }

    instance.router.navigate("quiz", { single: fixedTopic });

    // Phrase 1: sing wrong, score, then advance to phrase 2.
    await singPhrase();
    const toPhrase2 = [...document.querySelectorAll(".seq-btn-row button")]
      .find((b) => /Phrase 2/.test(b.textContent));
    expect(toPhrase2).toBeTruthy();
    toPhrase2.click();

    // Phrase 2: sing wrong, score, then advance to phrase 3.
    await singPhrase();
    const toPhrase3 = [...document.querySelectorAll(".seq-btn-row button")]
      .find((b) => /Phrase 3/.test(b.textContent));
    expect(toPhrase3).toBeTruthy();
    toPhrase3.click();

    // Phrase 3: sing wrong, score, then click the final "Score it".
    await singPhrase();
    const finalScoreBtn = [...document.querySelectorAll(".seq-btn-row button")]
      .find((b) => /Score it/.test(b.textContent));
    expect(finalScoreBtn).toBeTruthy();
    finalScoreBtn.click();

    const revealText = document.querySelector(".reveal").textContent;
    expect(revealText).toMatch(/Not quite/);
    // The score detail string includes per-phrase note counts; check that the
    // self-report sentinel answer never leaks into the reveal feedback.
    expect(revealText).not.toMatch(/I sang all three phrases/);
    expect(document.querySelectorAll(".reveal .staff-wrap")).toHaveLength(3);
  });
});

function auralTopicById(id) {
  return instance.ctx.content.auralGrades.flatMap((ag) => ag.topics).find((t) => t.id === id);
}

describe("DOM - sight-singing clef choice", () => {
  const M = globalThis.MTT.music;
  const octaveLower = (names) => names.replace(/-?\d+/g, (o) => String(Number(o) - 1));
  const shownNotes = () => JSON.parse(document.querySelector(".clef-picker .staff").getAttribute("data-staff")).notes;
  const pickClef = (clef) => document.querySelector(`.clef-picker button[data-clef="${clef}"]`).click();
  const open = (topicId, q) => openQuestion(instance, topicId, () => q);

  for (const accidentalType of ["flat", "sharp"]) {
    it(`renders the same ${accidentalType}-key phrase correctly in treble and bass clef`, () => {
      const topic = auralTopicById("g7-aural-sight-sing");
      const r = globalThis.MTT.rng.create(`clef-choice-${accidentalType}`);
      let fixed = null;
      for (let i = 0; i < 1000 && !fixed; i++) {
        const q = topic.questions(r);
        const sig = q.micTask.reading.written.keySignature;
        const hasWrittenAccidental = q.micTask.reading.written.notes.some((note) => note.accidental !== 0);
        if (sig.type === accidentalType && sig.count !== 0 && hasWrittenAccidental) fixed = q;
      }
      expect(fixed).toBeTruthy();

      const fixedTopic = Object.assign({}, topic, { questions: () => fixed });
      instance.router.navigate("quiz", { single: fixedTopic });

      const picker = document.querySelector(".clef-picker");
      const buttons = [...picker.querySelectorAll("button")];
      const treble = buttons.find((button) => button.dataset.clef === "treble");
      const bass = buttons.find((button) => button.dataset.clef === "bass");
      expect(treble.getAttribute("aria-pressed")).toBe("true");
      const trebleLabel = picker.querySelector(".staff").getAttribute("aria-label");

      bass.click();
      expect(bass.getAttribute("aria-pressed")).toBe("true");
      expect(treble.getAttribute("aria-pressed")).toBe("false");
      const bassLabel = picker.querySelector(".staff").getAttribute("aria-label");

      expect(trebleLabel).toMatch(/^Treble clef/);
      expect(bassLabel).toMatch(/^Bass clef/);
      expect(bassLabel.split(". Notes: ")[1]).toBe(octaveLower(trebleLabel.split(". Notes: ")[1]));
      const expectedNames = fixed.micTask.targets.map((target) => target.name).join(" ");
      if (accidentalType === "flat") {
        expect(expectedNames).toContain("♭");
        expect(expectedNames).not.toContain("♯");
      } else {
        expect(expectedNames).toContain("♯");
        expect(expectedNames).not.toContain("♭");
      }
    });
  }

  for (const topicId of [4, 5, 6, 7, 8].map((grade) => `g${grade}-aural-sight-sing`)) {
    it(`${topicId}: bass clef shows the line an octave lower, on the bass staff`, () => {
      const topic = auralTopicById(topicId);
      const r = globalThis.MTT.rng.create(`bass-register-${topicId}`);
      // Two ledger lines above the bass staff (E4) and the space above them.
      const bassCeiling = M.diatonic(M.spelled("F", 0, 4));
      const bassFloor = M.diatonic(M.spelled("G", 0, 2)) - 5;
      let highestTreble = -Infinity;
      for (let i = 0; i < 200; i++) {
        const { treble, bass } = topic.questions(r).micTask.reading.byClef;
        bass.notes.forEach((note, n) => {
          expect(M.spelledToMidi(note)).toBe(M.spelledToMidi(treble.notes[n]) - 12);
          expect(M.diatonic(note)).toBeLessThanOrEqual(bassCeiling);
          expect(M.diatonic(note)).toBeGreaterThanOrEqual(bassFloor);
        });
        highestTreble = Math.max(highestTreble, ...treble.notes.map(M.diatonic));
      }
      // The same notes drawn unmoved in bass clef would sit far above it.
      expect(highestTreble).toBeGreaterThan(bassCeiling);

      const q = open(topicId, topic.questions(r));
      expect(shownNotes()).toEqual(q.micTask.reading.byClef.treble.notes);
      pickClef("bass");
      expect(shownNotes()).toEqual(q.micTask.reading.byClef.bass.notes);
    });
  }

  it.each([4, 5])("plays the tonic and key chord in the chosen register at Grade %i", (grade) => {
    const topicId = `g${grade}-aural-sight-sing`;
    const q = open(topicId, auralTopicById(topicId).questions(globalThis.MTT.rng.create("free-register")));
    const chord = q.lead.chord;
    const note = vi.spyOn(globalThis.MTT.audio, "note").mockImplementation(() => {});
    try {
      pickClef("bass");
      q.audio();
      expect(note.mock.calls.map(([midi]) => midi)).toEqual([chord[0] - 12]);
      expect(q.lead.chord).toEqual(chord.map((n) => n - 12));
      expect(q.lead.note).toBeNull();
    } finally { note.mockRestore(); }
  });

  it.each(["g1-aural-sing", "g4-aural-memory", "g6-aural-sing-echo-two-part"])("keeps the hidden notes of a missed phrase (%s)", (topicId) => {
    const topic = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics).find((t) => t.id === topicId);
    const q = open(topicId, topic.questions(globalThis.MTT.rng.create("missed-phrase")));
    buttonByText(/^I couldn't/).click();
    const [miss] = instance.ctx.store.get().misses;
    expect(miss.staves).toHaveLength((q.micTask.phrases || [q]).length);
  });

  it.each([4, 5, 6, 7, 8])("keeps a missed Grade %i line, in the clef it was read in", (grade) => {
    const topicId = `g${grade}-aural-sight-sing`;
    const q = open(topicId, auralTopicById(topicId).questions(globalThis.MTT.rng.create("missed-line")));
    pickClef("bass");
    buttonByText(/couldn't manage it/).click();
    const [miss] = instance.ctx.store.get().misses;
    expect(miss.staves).toHaveLength(1);
    expect(miss.staves[0]).toMatchObject({ clef: "bass", notes: q.micTask.reading.byClef.bass.notes });
  });

  it("plays the key chord, starting note and accompaniment in the chosen register", () => {
    const q = open("g7-aural-sight-sing", auralTopicById("g7-aural-sight-sing").questions(globalThis.MTT.rng.create("bass-register-sound")));
    const trebleLead = { chord: q.lead.chord, note: q.lead.note };
    const heard = () => {
      const a = globalThis.MTT.audio;
      const played = [];
      const spies = [
        vi.spyOn(a, "note").mockImplementation((midi) => { played.push(midi); }),
        vi.spyOn(a, "sequenceRhythm").mockImplementation((notes) => { played.push(...notes); }),
        vi.spyOn(a, "after").mockImplementation((fn) => { fn(); }),
      ];
      try { q.audio(); } finally { spies.forEach((s) => s.mockRestore()); }
      return played;
    };
    const trebleSound = heard();
    expect(trebleLead.note).toBe(q.micTask.targets[0].midi);

    pickClef("bass");
    expect(q.lead.note).toBe(trebleLead.note - 12);
    expect(q.lead.chord).toEqual(trebleLead.chord.map((n) => n - 12));
    expect(heard()).toEqual(trebleSound.map((n) => n - 12));

    pickClef("treble");
    expect(q.lead.note).toBe(trebleLead.note);
  });

  it("grades a bass-clef take against the bass-clef octave", async () => {
    const topic = auralTopicById("g6-aural-sight-sing");
    const r = globalThis.MTT.rng.create("bass-register-grade");
    let q = null;
    // Repeated pitches would merge into one sung note without timing.
    for (let i = 0; i < 200 && !q; i++) {
      const c = topic.questions(r);
      const midis = c.micTask.targets.map((t) => t.midi);
      if (midis.every((m, k) => k === 0 || m !== midis[k - 1])) q = c;
    }
    expect(q).toBeTruthy();
    mic = fakeMic();
    open("g6-aural-sight-sing", q);
    const treble = q.micTask.targets;
    pickClef("bass");
    document.querySelector(".mic-start-btn").click();
    await new Promise((res) => setTimeout(res, 0));
    treble.forEach((t, k) => {
      for (let f = 0; f < 4 * q.micTask.durations[k]; f++) mic.onPitch({ midi: t.midi - 12, cents: 0, exact: t.midi - 12, clarity: 0.95 });
      mic.onPitch({ midi: null, cents: 0, exact: null, clarity: 0 });
    });
    for (let i = 0; i < 18; i++) mic.onPitch({ midi: null, cents: 0, exact: null, clarity: 0 });

    const result = document.querySelector(".mic-seq-result:not(.piano-practice-result)");
    const expected = [...result.querySelectorAll(".seq-row:first-child .seq-note")].map((n) => n.textContent);
    const sung = [...result.querySelectorAll(".seq-row:nth-child(2) .seq-note")];
    expect(expected).toEqual(treble.map((t) => octaveLower(t.name)));
    expect(sung.map((n) => n.classList.contains("miss"))).toEqual(treble.map(() => false));
    expect(result.querySelector(".seq-score").textContent).toMatch(`All ${treble.length} notes correct`);
    expect(result.querySelector(".seq-feedback").textContent).not.toMatch(/wrong octave/);
  });
});

describe("DOM - tap-the-pulse interaction (needs no mic)", () => {
  it("renders a pulse panel, captures keyboard taps, and scores without leaking the sentinel", async () => {
    const topic = auralTopicById("g0-aural-pulse");
    const fixed = topic.questions(globalThis.MTT.rng.create("pulse-fixed"));
    const fixedTopic = Object.assign({}, topic, { questions: () => fixed });

    vi.useFakeTimers();
    instance.router.navigate("quiz", { single: fixedTopic });
    expect(document.querySelector(".mic-pulse-panel")).toBeTruthy();

    document.querySelector(".mic-start-btn").click();
    for (let i = 0; i < 6; i++) {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { code: "Space", key: " " }));
    }
    document.dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyA", key: "a" }));

    const playMs = fixed.micTask.beatMs * fixed.micTask.totalBeats;
    await vi.advanceTimersByTimeAsync(playMs + 700);
    expect(document.querySelectorAll(".seq-btn-row")).toHaveLength(1);
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelectorAll(".seq-btn-row")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(playMs + 700);
    vi.useRealTimers();

    const scoreBtn = [...document.querySelectorAll(".seq-btn-row button")].find((b) => /Score it/.test(b.textContent));
    expect(scoreBtn).toBeTruthy();
    scoreBtn.click();

    const reveal = document.querySelector(".reveal");
    expect(reveal).toBeTruthy();
    expect(reveal.textContent).not.toMatch(/I tapped the pulse/);
  });

  it("removes its document key handler on teardown so taps can't outlive the view", () => {
    const topic = auralTopicById("g0-aural-pulse");
    const fixed = topic.questions(globalThis.MTT.rng.create("pulse-teardown"));
    const fixedTopic = Object.assign({}, topic, { questions: () => fixed });
    instance.router.navigate("quiz", { single: fixedTopic });
    document.querySelector(".mic-start-btn").click();
    // Navigating away runs the view teardown; a lingering keydown must not throw.
    instance.router.navigate("home");
    expect(() => document.dispatchEvent(new window.KeyboardEvent("keydown", { code: "Space", key: " " }))).not.toThrow();
  });
});

describe("DOM - clap-back falls back to match-the-notation without a mic", () => {
  it("shows the fallback message and grades a picked notation pattern", () => {
    // jsdom exposes no navigator.mediaDevices, so audioInput.isAvailable() is false.
    const topic = auralTopicById("g4-aural-time");
    const fixed = topic.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap-fixed"));
    const fixedTopic = Object.assign({}, topic, { questions: () => fixed });
    instance.router.navigate("quiz", { single: fixedTopic });

    const panel = document.querySelector(".mic-clap-panel");
    expect(panel).toBeTruthy();
    expect(panel.textContent).toMatch(/Microphone not available/);

    // The notation choices render as HTML (glyphs), not literal tags.
    const buttons = [...document.querySelectorAll(".mic-self-report button")];
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    const correct = buttons.find((b) => b._choice === fixed.answer);
    expect(correct).toBeTruthy();
    expect(correct.textContent).not.toMatch(/<b>/); // markup rendered, not shown literally

    correct.click();
    const reveal = document.querySelector(".reveal");
    expect(reveal.textContent).toMatch(/Correct/);
  });
});

// Drive one sung take: feed `readingMidis` as sung pitches then trailing
// silence, click "Score it", and report the reveal verdict plus the recorded
// SRS card. Widely-spaced targets keep note segmentation deterministic.
async function singTake(readingMidis, { topicId = "g4-aural-sight-sing", task } = {}) {
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  const inst = openPage({ state: RETURNING, seed: "sing-grade" });
  const topic = inst.ctx.content.auralGrades.flatMap((ag) => ag.topics)
    .find((t) => t.id === topicId);
  const base = topic.questions(globalThis.MTT.rng.create("sightsing-fixed"));
  const targets = [
    { midi: 60, name: "C4" }, { midi: 64, name: "E4" }, { midi: 67, name: "G4" },
    { midi: 71, name: "B4" }, { midi: 74, name: "D5" },
  ];
  const fixedQuestion = Object.assign({}, base, {
    micTask: Object.assign({}, base.micTask, { targets, reading: null, toleranceSemitones: 1.0 }, task),
  });
  const fixedTopic = Object.assign({}, topic, { questions: () => fixedQuestion });

  mic = fakeMic();
  inst.router.navigate("quiz", { single: fixedTopic });
  document.querySelector(".mic-start-btn").click();
  await new Promise((r) => setTimeout(r, 0)); // let the mic open (beginListening)
  expect(mic.onPitch).toBeTruthy();
  readingMidis.forEach((m) => mic.onPitch({ midi: m, cents: 0, exact: m, clarity: m == null ? 0.2 : 0.9 }));
  for (let i = 0; i < 63; i++) mic.onPitch({ midi: null, cents: 0, exact: null, clarity: 0 });

  const result = document.querySelector(".mic-seq-result:not(.piano-practice-result)");
  const rhythmCells = [...result.querySelectorAll(".seq-rhythm-row .seq-note")].map((n) => n.textContent);
  const feedback = result.querySelector(".seq-feedback")?.textContent;
  const scoreBtn = [...document.querySelectorAll(".seq-btn-row button")]
    .find((b) => /Score it/.test(b.textContent));
  expect(scoreBtn).toBeTruthy();
  scoreBtn.click();

  return {
    rhythmCells,
    feedback,
    revealText: document.querySelector(".reveal").textContent,
    card: inst.store.srsMap()[fixedQuestion.meta.objectiveId],
  };
}

describe("DOM - graded singing credit", () => {
  it("a 4-of-5 take is credited as correct, unlike a take that matches nothing", async () => {
    // Four target pitches sung, one (the middle) off, final note landing.
    const four = [
      60, 60, 60, 60, 64, 64, 64, 64, 69, 69, 69, 69, 71, 71, 71, 71, 74, 74, 74, 74,
    ];
    const none = new Array(20).fill(69); // one off-key pitch throughout: 0 of 5

    const good = await singTake(four);
    const bad = await singTake(none);

    expect(good.revealText).toMatch(/Correct/);
    expect(good.card.correct).toBe(1);
    expect(good.card.streak).toBe(1);

    expect(bad.revealText).toMatch(/Not quite/);
    expect(bad.card.correct).toBe(0);
    expect(bad.card.lapses).toBe(1);
  });

  it("paints a within-tolerance-but-inexact note as close, not a full match", async () => {
    // Slot 4 sung a semitone sharp (75 vs 74): within ±1 tolerance yet inexact.
    const closeFinal = [
      60, 60, 60, 60, 64, 64, 64, 64, 67, 67, 67, 67, 71, 71, 71, 71, 75, 75, 75, 75,
    ];
    await singTake(closeFinal);
    const sung = [...document.querySelectorAll(".mic-seq-result .seq-note.close")];
    expect(sung.length).toBeGreaterThanOrEqual(1);
  });
});

describe("DOM - rhythm-aware singing grade", () => {
  // Five pitches sung with one unclear frame between notes; `beats` sets each
  // note's length at 6 frames per beat.
  function phrase(beats) {
    const pitches = [60, 64, 67, 71, 74];
    return pitches.flatMap((m, i) => [...Array(beats[i] * 6 - 1).fill(m), null]);
  }
  const durations = [2, 1, 1, 2, 2];

  // The plain start path, so the take is fed straight after opening the mic.
  const rhythmTake = (beats) => singTake(phrase(beats), {
    topicId: "g4-aural-memory",
    task: { durations, autoPlayAndRespondMs: undefined },
  });

  it("credits right pitches in the right rhythm and shows a separate rhythm row", async () => {
    const res = await rhythmTake(durations);
    expect(res.rhythmCells).toEqual(["✓", "✓", "✓", "✓", "–"]);
    expect(res.feedback).toBe("Pitch and rhythm matched.");
    expect(res.revealText).toMatch(/Correct/);
    expect(res.card.correct).toBe(1);
  });

  it("does not credit right pitches sung in the wrong rhythm", async () => {
    const res = await rhythmTake([1, 1, 1, 1, 1]);
    expect(res.rhythmCells.some((c) => c === "long" || c === "short")).toBe(true);
    expect(res.feedback).toMatch(/^Pitch shape matched;/);
    expect(res.revealText).toMatch(/Not quite/);
    expect(res.revealText).toMatch(/note lengths in time/);
    expect(res.card.correct).toBe(0);
  });
});

describe("DOM - slower replay for singing/memory tasks", () => {
  function micTopicWithAudio(step, dur) {
    const baseTopic = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics)[0];
    return Object.assign({}, baseTopic, {
      questions: () => testQuestion({
        prompt: "Listen and sing it back",
        choices: ["I sang it correctly", "I did not"],
        answer: "I sang it correctly",
        audio: () => globalThis.MTT.audio.sequence([60, 62, 64], step, dur),
        micTask: { type: "sequence", targets: [{ midi: 60, name: "C4" }] },
      }, "test.mic-replay"),
    });
  }

  it("offers a 'Replay slower' button next to 'Hear it' for a micTask question", () => {
    instance.router.navigate("quiz", { single: micTopicWithAudio(0.3, 0.4) });
    const hearIt = audioButton(/Hear it/);
    const slower = audioButton(/Replay slower/);
    expect(hearIt).toBeTruthy();
    expect(slower).toBeTruthy();
  });

  it("does not offer 'Replay slower' for a standard (non-micTask) audio question", () => {
    const baseTopic = instance.ctx.content.grades[0].topics[0];
    const fixedTopic = Object.assign({}, baseTopic, {
      questions: () => testQuestion({ prompt: "Listen", choices: ["A", "B"], answer: "A", audio: () => {} }),
    });
    instance.router.navigate("quiz", { single: fixedTopic });
    const slower = audioButton(/Replay slower/);
    expect(slower).toBeUndefined();
  });

  it("stretches the step/dur passed to the audio layer by 1.5x on 'Replay slower'", () => {
    const audio = globalThis.MTT.audio;
    const realSequence = audio.sequence;
    const calls = [];
    audio.sequence = (...args) => { calls.push(args); };
    try {
      instance.router.navigate("quiz", { single: micTopicWithAudio(0.3, 0.4) });
      calls.length = 0; // drop the automatic play-on-load call
      const slower = audioButton(/Replay slower/);
      slower.click();

      expect(calls.length).toBe(1);
      const [, step, dur] = calls[0];
      expect(step).toBeCloseTo(0.45); // 0.3 * 1.5
      expect(dur).toBeCloseTo(0.6); // 0.4 * 1.5
      // The stretch is scoped to the one replay call - a later normal "Hear it"
      // must go back to the original timing.
      calls.length = 0;
      const hearIt = audioButton(/Hear it/);
      hearIt.click();
      expect(calls[0][1]).toBeCloseTo(0.3);
      expect(calls[0][2]).toBeCloseTo(0.4);
    } finally {
      audio.sequence = realSequence;
    }
  });
});

describe("DOM - slower replay on the piano", () => {
  it("stretches the timing once", () => {
    const steps = [];
    const undo = readyPiano({ events: (list) => { steps.push(list[1].at - list[0].at); } });
    try {
      const base = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics)[0];
      instance.router.navigate("quiz", { single: Object.assign({}, base, {
        questions: () => testQuestion({
          prompt: "Listen and sing it back",
          choices: ["I sang it correctly", "I did not"],
          answer: "I sang it correctly",
          audio: () => globalThis.MTT.audio.sequence([60, 62], 0.4, 0.4),
          micTask: { type: "sequence", targets: [{ midi: 60, name: "C4" }] },
        }, "test.mic-replay-piano"),
      }) });
      steps.length = 0;
      audioButton(/Replay slower/).click();
      expect(steps).toHaveLength(1);
      expect(steps[0]).toBeCloseTo(0.6);
    } finally {
      undo();
    }
  });
});

describe("DOM - slower replay of multi-phase stimuli", () => {
  it("stretches a later phase's delay and its own timing", async () => {
    const audio = globalThis.MTT.audio;
    const realSequence = audio.sequence;
    const calls = [];
    audio.sequence = (...args) => { calls.push({ at: Date.now(), step: args[1] }); };
    const baseTopic = instance.ctx.content.auralGrades.flatMap((ag) => ag.topics)[0];
    const topic = Object.assign({}, baseTopic, {
      questions: () => testQuestion({
        prompt: "Listen and sing it back",
        choices: ["I sang it correctly", "I did not"],
        answer: "I sang it correctly",
        audio: () => {
          audio.sequence([60, 62], 0.4, 0.4);
          audio.after(() => audio.sequence([64, 65], 0.4, 0.4), 1000);
        },
        micTask: { type: "sequence", targets: [{ midi: 60, name: "C4" }] },
      }, "test.mic-replay-phases"),
    });
    vi.useFakeTimers();
    try {
      instance.router.navigate("quiz", { single: topic });
      audio.cancel();
      calls.length = 0;
      const t0 = Date.now();
      audioButton(/Replay slower/).click();
      await vi.advanceTimersByTimeAsync(1400);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(200);
      expect(calls).toHaveLength(2);
      expect(calls[1].at - t0).toBe(1500);
      expect(calls[1].step).toBeCloseTo(0.6);
    } finally {
      audio.sequence = realSequence;
    }
  });
});

describe("DOM - clap-back on the microphone", () => {
  beforeEach(() => { mic = fakeMic(); });

  function clapQuestion(targetIOIs) {
    const topic = auralTopicById("g4-aural-time");
    const base = topic.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap-mic"));
    const q = Object.assign({}, base, { lead: undefined, micTask: Object.assign({}, base.micTask, { targetIOIs, autoPlayAndRespondMs: 1000 }) });
    return Object.assign({}, topic, { questions: () => q });
  }

  // Opens the mic on a rhythm and returns a function that lets it hear claps
  // at the given times until `until`.
  async function listenTo(gaps) {
    instance.router.navigate("quiz", { single: clapQuestion(gaps) });
    vi.useFakeTimers();
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(1010);
    let t = 0;
    return (clapAt, until) => {
      for (; t <= until; t += 16) mic.onFrame({ t, energy: clapAt.some((c) => t >= c && t < c + 32) ? 0.3 : 0.001 });
    };
  }
  const clapScore = () => document.querySelector(".mic-clap-panel .seq-score");

  it("waits out a minim inside the pattern instead of ending the take", async () => {
    const hear = await listenTo([500, 1000, 500]);
    hear([200, 700, 1700, 2200], 4000);
    expect(clapScore().textContent).toBe("Rhythm matched.");
  });

  it("keeps listening after a knock before the rhythm, and does not count it", async () => {
    const hear = await listenTo([500, 500, 250, 250]);
    hear([200], 3000);
    expect(clapScore()).toBeNull();
    hear([3200, 3700, 4200, 4450, 4700], 6000);
    expect(clapScore().textContent).toBe("Rhythm matched. A sound apart from the rhythm was ignored.");
  });

  it("ends a take with a clap missing after a long pause, or when told to", async () => {
    const claps = [200, 700, 1200, 1450];
    const waited = await listenTo([500, 500, 250, 250]);
    waited(claps, 6000);
    expect(clapScore()).toBeNull();
    waited(claps, 6600);
    expect(clapScore().textContent).toMatch(/note 5 was missed/);
    vi.useRealTimers();

    const told = await listenTo([500, 500, 250, 250]);
    told(claps, 2000);
    document.querySelector(".mic-clap-panel > .take-done").click();
    expect(clapScore().textContent).toMatch(/note 5 was missed/);
    expect(document.querySelector(".mic-clap-panel > .take-done").hidden).toBe(true);
  });

  it("clears the last take's result and buttons when a new take starts", async () => {
    const hear = await listenTo([500, 500, 500]);
    hear([200, 700, 1200, 1700], 3500);
    const scoreButtons = () => [...document.querySelectorAll(".mic-clap-panel .seq-btn-row button")].filter((b) => /Score it/.test(b.textContent));
    expect(scoreButtons()).toHaveLength(1);
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    expect(scoreButtons()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1010);
    for (let t = 0; t <= 6500; t += 16) mic.onFrame({ t, energy: t >= 200 && t < 232 ? 0.3 : 0.001 });
    expect(scoreButtons()).toHaveLength(1);
  });

  it("never opens the mic once the question has been left during playback", async () => {
    instance.router.navigate("quiz", { single: clapQuestion([500, 500]) });
    vi.useFakeTimers();
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(100);
    instance.router.navigate("home");
    await vi.advanceTimersByTimeAsync(2000);
    expect(mic.opened).toBe(0);
  });
});
