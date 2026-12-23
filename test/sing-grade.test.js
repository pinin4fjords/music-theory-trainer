import { describe, it, expect } from "vitest";
import { sing } from "./sung-takes.js";

const SG = globalThis.MTT.singGrade;
const HOP = SG.DEFAULTS.hopMs;

function take(notes, target, singOpts) {
  const seg = SG.segment(sing(notes, singOpts), target);
  return { seg, g: SG.grade(seg.notes, target) };
}

const TARGET = { midis: [60, 62, 64, 62, 60], durations: [1, 1, 2, 1, 2] };
const CORRECT = [[60, 1], [62, 1], [64, 2], [62, 1], [60, 2]];

describe("singGrade.segment", () => {
  it("recovers onsets in frame time", () => {
    const { seg } = take(CORRECT, TARGET);
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 62, 64, 62, 60]);
    expect(seg.notes.map((n) => n.onsetMs)).toEqual([0, 6, 12, 24, 30].map((f) => f * HOP));
  });

  it("splits repeated notes at the re-articulation gap", () => {
    const seg = SG.segment(sing([[60, 1], [60, 2], [62, 1]]), { midis: [60, 60, 62], durations: [2, 1, 1] });
    expect(seg.notes.map((n) => n.onsetMs)).toEqual([0, 6 * HOP, 18 * HOP]);
  });

  it("joins a legato note with a brief dropout back together", () => {
    const frames = [
      ...Array(4).fill({ midi: 60, clarity: 0.9 }),
      { midi: null, clarity: 0.3 },
      ...Array(4).fill({ midi: 60, clarity: 0.9 }),
      ...Array(6).fill({ midi: 64, clarity: 0.9 }),
    ];
    const seg = SG.segment(frames, { midis: [60, 64] });
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 64]);
    expect(seg.notes[1].onsetMs).toBe(9 * HOP);
  });

  it("discards single-frame detector blips such as octave errors", () => {
    const frames = [
      ...Array(5).fill({ midi: 60, clarity: 0.9 }),
      { midi: 72, clarity: 0.9 },
      ...Array(5).fill({ midi: 60, clarity: 0.9 }),
      ...Array(6).fill({ midi: 67, clarity: 0.9 }),
    ];
    const seg = SG.segment(frames, { midis: [60, 67] });
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 67]);
  });

  it("keeps a repeated note apart when another note briefly drops out", () => {
    const target = { midis: [60, 60, 64, 62], durations: [1, 1, 2, 1] };
    const frames = sing([[60, 1], [60, 1], [64, 2], [62, 1]]);
    frames[17] = { midi: null, clarity: 0.3 };
    const seg = SG.segment(frames, target);
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 60, 64, 62]);
    expect(seg.notes.map((n) => n.onsetMs)).toEqual([0, 6, 12, 24].map((f) => f * HOP));
  });

  it("tolerates a pickup-like late start: leading silence does not shift intervals", () => {
    const frames = [...Array(7).fill({ midi: null, clarity: 0.1 }), ...sing(CORRECT)];
    const seg = SG.segment(frames, TARGET);
    const g = SG.grade(seg.notes, TARGET);
    expect(g.rhythm.score).toBe(1);
  });

  it("distinguishes silence, unclear sound and a partial take", () => {
    const three = { midis: [60, 62, 64] };
    expect(SG.segment(Array(20).fill({ midi: null, clarity: 0.1 }), three).reason).toBe("silent");
    expect(SG.segment(Array(20).fill({ midi: null, clarity: 0.6 }), three).reason).toBe("unclear");
    expect(SG.segment([{ midi: 60, clarity: 0.9 }, { midi: 62, clarity: 0.9 }], three).reason).toBe("short");
  });
});

describe("singGrade.grade", () => {
  it("gives full marks to a correct phrase", () => {
    const { g } = take(CORRECT, TARGET);
    expect(g.pitch.score).toBe(1);
    expect(g.intervals.score).toBe(1);
    expect(g.rhythm.score).toBe(1);
    expect(g.finalOk).toBe(true);
    expect(g.combined).toBeCloseTo(1, 10);
    expect(g.pass).toBe(true);
    expect(g.feedback).toBe("Pitch and rhythm matched.");
  });

  it("does not penalise a uniformly slower or faster tempo", () => {
    for (const beatFrames of [4, 9]) {
      const { g } = take(CORRECT, TARGET, { beatFrames });
      expect(g.rhythm.score).toBe(1);
      expect(g.pass).toBe(true);
    }
  });

  it("never gives full credit for correct pitches in an even, wrong rhythm", () => {
    const even = CORRECT.map(([m]) => [m, 1]);
    const { g } = take(even, TARGET);
    expect(g.pitch.score).toBe(1);
    expect(g.rhythm.score).toBeLessThan(1);
    expect(g.combined).toBeLessThan(1);
    expect(g.feedback).toBe("Pitch shape matched; note 3 was cut short.");
  });

  it("fails a take whose rhythm is substantially wrong even with every pitch right", () => {
    const target = { midis: [60, 62, 64, 62, 60], durations: [2, 1, 1, 2, 2] };
    const { g } = take(CORRECT.map(([m]) => [m, 1]), target);
    expect(g.pitch.score).toBe(1);
    expect(g.rhythm.score).toBeLessThan(SG.DEFAULTS.rhythmPassFraction);
    expect(g.pass).toBe(false);
  });

  it("names a single held-too-long note while keeping pitch credit", () => {
    const target = { midis: [60, 62, 64, 65, 67], durations: [1, 1, 1, 1, 1] };
    const sungNotes = [[60, 1], [62, 2], [64, 1], [65, 1], [67, 1]];
    const { g } = take(sungNotes, target);
    expect(g.perNote[1].timing).toBe("long");
    expect(g.rhythm.matched).toBe(3);
    expect(g.feedback).toBe("Pitch shape matched; note 2 was held too long.");
    expect(g.pass).toBe(true);
  });

  it("reports pitch errors with direction when the rhythm is right", () => {
    const sungNotes = [[60, 1], [62, 1], [66, 2], [62, 1], [60, 2]];
    const { g } = take(sungNotes, TARGET);
    expect(g.rhythm.score).toBe(1);
    expect(g.perNote[2].pitch).toBe("miss");
    expect(g.feedback).toBe("Rhythm matched; note 3 was too high.");
  });

  it("keeps scheduling quality on the same side of the pass line as the verdict", () => {
    const target = { midis: [60, 64, 67, 71, 74] };
    const oneWrong = take([[60, 1], [64, 1], [69, 1], [71, 1], [74, 1]], target).g;
    expect(oneWrong.pass).toBe(true);
    expect(oneWrong.combined).toBeLessThan(SG.DEFAULTS.passFraction);
    expect(oneWrong.quality).toBeGreaterThanOrEqual(SG.DEFAULTS.passFraction);

    const even = take(CORRECT.map(([m]) => [m, 1]), { ...TARGET, durations: [2, 1, 1, 2, 2] }).g;
    expect(even.pass).toBe(false);
    expect(even.quality).toBeLessThan(SG.DEFAULTS.passFraction);
  });

  it("requires the final note to land", () => {
    const sungNotes = [[60, 1], [62, 1], [64, 2], [62, 1], [57, 2]];
    const { g } = take(sungNotes, TARGET);
    expect(g.finalOk).toBe(false);
    expect(g.pass).toBe(false);
    expect(g.feedback).toBe("Rhythm matched; note 5 was too low.");
  });

  it("ignores octave and grades pitch only when no durations are given", () => {
    const target = { midis: [60, 64, 67] };
    const { g } = take([[48, 1], [52, 1], [55, 1]], target);
    expect(g.rhythm).toBe(null);
    expect(g.pitch.score).toBe(1);
    expect(g.pass).toBe(true);
    expect(g.feedback).toBe("Pitch matched.");
  });

  describe("pitch tolerance in cents", () => {
    const target = { midis: [60, 62, 64, 62, 60] };
    const ON = [[60, 1], [62, 1], [64, 1], [62, 1], [60, 1]];

    it("by default credits nothing nearer another note", () => {
      const sungWith = (off) => SG.grade([{ midi: 60 + off, onsetMs: 0 }], { midis: [60] }).perNote[0].pitch;
      expect(sungWith(0.45)).toBe("close");
      expect(sungWith(-0.45)).toBe("close");
      expect(sungWith(0.55)).toBe("miss");
      expect(sungWith(-0.55)).toBe("miss");
    });

    it("fails a phrase sung a semitone off throughout", () => {
      const { g } = take(ON.map(([m, b]) => [m + 1, b]), target);
      expect(g.pitch.matched).toBe(0);
      expect(g.pass).toBe(false);
    });

    it("fails a minor third sung for a major one", () => {
      const { g } = take([[60, 1], [62, 1], [63, 1], [62, 1], [60, 1]], { midis: [60, 62, 64, 62, 60] });
      expect(g.perNote[2].pitch).toBe("miss");
      expect(g.feedback).toBe("Note 3 was too low.");
    });

    it("passes a slightly sharp note but says so", () => {
      const { g } = take([[60, 1], [62, 1], [64.4, 1], [62, 1], [60, 1]], target);
      expect(g.perNote[2].pitch).toBe("close");
      expect(g.pass).toBe(true);
      expect(g.feedback).toBe("Note 3 was slightly sharp.");
    });

    it("counts a note within a quarter-tone as spot on", () => {
      const { g } = take(ON.map(([m, b]) => [m - 0.2, b]), target);
      expect(g.perNote.every((p) => p.pitch === "match")).toBe(true);
      expect(g.feedback).toBe("Pitch matched.");
    });

    it("does not credit a skipped note by splitting its neighbour", () => {
      const { seg, g } = take([[60, 1], [62, 1], [64, 2], [60, 1]], target);
      expect(seg.notes).toHaveLength(5);
      expect(g.perNote[3].pitch).toBe("miss");
      expect(g.perNote[3].unsung).toBe(true);
      expect(g.feedback).toBe("Note 4 was not heard.");
    });

    it("passes a whole phrase an octave down", () => {
      const { g } = take(ON.map(([m, b]) => [m - 12, b]), target);
      expect(g.pass).toBe(true);
    });

    it("fails a phrase whose notes jump between octaves", () => {
      const { g } = take([[60, 1], [62, 1], [52, 1], [62, 1], [60, 1]], target);
      expect(g.pitch.score).toBe(1);
      expect(g.pass).toBe(false);
      expect(g.feedback).toBe("Note 3 was in the wrong octave.");
    });
  });

  it("scores nothing when nothing was detected", () => {
    const g = SG.grade(null, TARGET);
    expect(g.pass).toBe(false);
    expect(g.pitch.score).toBe(0);
    expect(g.rhythm).toBe(null);
  });
});

describe("a take sung without gaps", () => {
  const smooth = { gap: 0 };

  it("cuts at a semitone", () => {
    const target = { midis: [60, 64, 65, 67], durations: [3, 1, 1, 1] };
    const { seg, g } = take([[60, 3], [64, 1], [65, 1], [67, 1]], target, smooth);
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 64, 65, 67]);
    expect(seg.notes.map((n) => n.onsetMs)).toEqual([0, 18, 24, 30].map((f) => f * HOP));
    expect(g.pass).toBe(true);
  });

  it("places a repeated note where the rhythm has it", () => {
    const target = { midis: [60, 60, 62, 60], durations: [1, 2, 4, 1] };
    const { seg, g } = take([[60, 1], [60, 2], [62, 4], [60, 1]], target, smooth);
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 60, 62, 60]);
    expect(g.rhythm.score).toBe(1);
    expect(g.pass).toBe(true);
  });

  it("does not credit the wrong side of a semitone", () => {
    const target = { midis: [60, 64, 65], durations: [1, 1, 1] };
    const { g } = take([[60, 1], [65, 1], [64, 1]], target, smooth);
    expect(g.pitch.matched).toBe(1);
    expect(g.pass).toBe(false);
  });

  it("gives a left-out note no pitch or rhythm credit", () => {
    const target = { midis: [63, 65, 63, 67, 63], durations: [2, 1, 1, 2, 2] };
    const { g } = take([[63, 2], [65, 1], [67, 2], [63, 2]], target, smooth);
    expect(g.perNote.map((p) => p.unsung)).toEqual([false, false, true, false, false]);
    expect(g.rhythm.matched).toBe(2);
    expect(g.pass).toBe(false);
    expect(g.feedback).toBe("Note 3 was not heard.");
  });
});

describe("takes that nearly mislead the division into notes", () => {
  it("catches a whole extra note, smooth or not", () => {
    const target = { midis: [70, 72, 74, 72], durations: [1, 1, 1, 1] };
    const extras = [[70, 72, 74, 68, 72], [70, 72, 74, 72, 68]];
    for (const midis of extras) {
      for (const gap of [0, 1]) {
        const { g } = take(midis.map((m) => [m, 1]), target, { beatFrames: 8, gap });
        expect(g.pass, `${midis} with gap ${gap}`).toBe(false);
      }
    }
    expect(take(extras[0].map((m) => [m, 1]), target, { gap: 0 }).g.feedback).toContain("extra sound around note 4");
  });

  it("hears a note only one frame long between gaps", () => {
    const target = { midis: [67, 66, 64, 62, 64], durations: [1, 1, 0.5, 0.5, 1] };
    const { g } = take(target.midis.map((m, i) => [m, target.durations[i]]), target, { beatFrames: 4 });
    expect(g.pass).toBe(true);
    expect(g.feedback).toBe("Pitch and rhythm matched.");
  });

  it("does not take a scoop for a note", () => {
    const note = [66, 66.5, ...Array(14).fill(67)].map((midi) => ({ midi, clarity: 0.9 }));
    const target = { midis: [67, 67], durations: [2, 2] };
    expect(SG.grade(SG.segment([...note, ...note], target).notes, target).pass).toBe(true);
  });

  it("hears both notes of a narrow semitone", () => {
    const target = { midis: [60, 64, 65], durations: [1, 1, 1] };
    const { g } = take([[60, 1], [64.4, 1], [64.6, 1]], target, { gap: 0, beatFrames: 8 });
    expect(g.pass).toBe(true);
    expect(g.feedback).not.toContain("not heard");
  });
});

describe("interval tolerance", () => {
  const sing = (midis) => SG.grade(midis.map((midi, i) => ({ midi, onsetMs: i * 500 })), { midis: [60, 64] });

  it("credits an interval sung under three-quarters of a semitone out", () => {
    expect(sing([60, 63.3]).intervals.matched).toBe(1);
  });

  it("does not credit a minor third sung for a major one", () => {
    expect(sing([60, 63]).intervals.matched).toBe(0);
  });
});

describe("gradePhrases", () => {
  const phrases = (...correct) => correct.map((c) => ({ correct: c, quality: c ? 1 : 0 }));

  it("passes when enough phrases are correct, including the last", () => {
    const r = SG.gradePhrases(phrases(true, false, true, true, true));
    expect(r.correct).toBe(4);
    expect(r.pass).toBe(true);
    expect(r.quality).toBeCloseTo(0.8);
  });

  it("fails when the last phrase is wrong, however many others are right", () => {
    expect(SG.gradePhrases(phrases(true, true, true, true, false)).pass).toBe(false);
  });

  it("fails when too few phrases are correct", () => {
    expect(SG.gradePhrases(phrases(true, false, false, true, true)).pass).toBe(false);
  });

  it("fails an empty take", () => {
    expect(SG.gradePhrases([]).pass).toBe(false);
  });
});
