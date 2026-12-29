// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import { sing } from "./sung-takes.js";

const { singGrade: SG, srs } = globalThis.MTT;
const HOP = SG.DEFAULTS.hopMs;

function take(notes, target, singOpts) {
  const seg = SG.segment(sing(notes, singOpts), target);
  return { seg, g: SG.grade(seg, target) };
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
    const g = SG.grade(seg, TARGET);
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
    expect(oneWrong.combined).toBeLessThan(srs.QUALITY_PASS);
    expect(oneWrong.quality).toBeGreaterThanOrEqual(srs.QUALITY_PASS);

    const even = take(CORRECT.map(([m]) => [m, 1]), { ...TARGET, durations: [2, 1, 1, 2, 2] }).g;
    expect(even.pass).toBe(false);
    expect(even.quality).toBeLessThan(srs.QUALITY_PASS);
  });

  it("schedules a pass as a pass and a fail as less, whatever the score", () => {
    const due = { ...srs.defaultCard(), box: 1, seen: 1, correct: 1, streak: 1, dueAt: 0 };
    const boxAfter = (pass, score) => srs.update(due, { correct: pass, quality: SG.qualityFor(pass, score), now: 1 }).box;
    [0, 0.5, 0.79, 0.8, 1].forEach((score) => {
      expect(boxAfter(true, score), `pass at ${score}`).toBe(2);
      expect(boxAfter(false, score), `fail at ${score}`).toBeLessThan(2);
    });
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
      const sungWith = (off) => SG.grade({ notes: [{ midi: 60 + off, onsetMs: 0 }] }, { midis: [60] }).perNote[0].pitch;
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
    expect(SG.grade(SG.segment([...note, ...note], target), target).pass).toBe(true);
  });

  it("hears both notes of a narrow semitone", () => {
    const target = { midis: [60, 64, 65], durations: [1, 1, 1] };
    const { g } = take([[60, 1], [64.4, 1], [64.6, 1]], target, { gap: 0, beatFrames: 8 });
    expect(g.pass).toBe(true);
    expect(g.feedback).not.toContain("not heard");
  });
});

describe("sounds beside a sung phrase", () => {
  const silence = (n) => Array(n).fill({ midi: null, clarity: 0.2 });
  const sound = (midi, n) => Array(n).fill({ midi, clarity: 0.9 });
  const gradeFrames = (frames, target = TARGET) => SG.grade(SG.segment(frames, target), target);

  it("leaves out a cough before, after or within the phrase, smooth or not", () => {
    for (const gap of [0, 1]) {
      const phrase = sing(CORRECT, { gap });
      for (const n of [1, 2, 3, 4]) {
        const cough = sound(55.6, n);
        const takes = {
          before: [...cough, ...silence(5), ...phrase],
          after: [...phrase, ...silence(5), ...cough],
          both: [...cough, ...silence(5), ...phrase, ...silence(5), ...cough],
        };
        for (const [where, frames] of Object.entries(takes)) {
          const g = gradeFrames(frames);
          expect(g.combined, `${n} frames ${where}, gap ${gap}: ${g.feedback}`).toBeCloseTo(1);
          // A single frame is a detector blip, not a sound to report.
          if (n > 1) expect(g.feedback).toMatch(/^Pitch and rhythm matched\. .*apart from the phrase w(as|ere) ignored\.$/);
        }
      }
    }
    const free = { midis: TARGET.midis };
    const paused = [...sing(CORRECT.slice(0, 3)), ...silence(5), ...sound(55.6, 3), ...silence(5), ...sing(CORRECT.slice(3))];
    expect(gradeFrames(paused, free).feedback).toBe("Pitch matched. A short sound apart from the phrase was ignored.");
  });

  it("keeps short notes that belong to the phrase", () => {
    const detached = (midis) => midis.flatMap((m) => [...sound(m, 3), ...silence(4)]);
    const even = (midis) => ({ midis, durations: midis.map(() => 1) });
    for (const midis of [[60, 60, 62], [64, 62, 62], [60, 62, 64], [60, 60, 62, 62]]) {
      expect(gradeFrames(detached(midis), even(midis)).feedback, String(midis)).toBe("Pitch and rhythm matched.");
    }
    const lostFrame = [...sound(60, 3), ...silence(1), ...sound(60, 3), ...sound(62, 7), ...silence(4), ...sound(64, 3)];
    expect(gradeFrames(lostFrame, { midis: [60, 62, 64], durations: [1, 1.5, 1] }).feedback).toBe("Pitch and rhythm matched.");
  });

  it("counts two short notes in a row as sung", () => {
    const falseStart = [...sound(65, 4), ...silence(4), ...sound(57, 4), ...silence(4), ...sing(CORRECT)];
    expect(SG.segment(falseStart, TARGET).strays).toBeLessThan(2);
  });

  it("keeps a short sound the phrase cannot do without", () => {
    const wrongLast = [...sing(CORRECT.slice(0, -1)), ...silence(5), ...sound(57, 3)];
    expect(gradeFrames(wrongLast).perNote[4].midi).toBe(57);
    expect(gradeFrames(wrongLast).pass).toBe(false);
    const wrongFirst = [...sound(65, 3), ...silence(5), ...sing(CORRECT.slice(1))];
    expect(gradeFrames(wrongFirst).perNote[0].midi).toBe(65);
  });

  it("keeps an extra note as long as the others, or as detached", () => {
    const long = [...sing(CORRECT), ...silence(5), ...sound(65, 6)];
    expect(gradeFrames(long).pass).toBe(false);
    const free = { midis: [60, 62, 64, 62, 60] };
    const detached = [...free.midis, 65].flatMap((m) => [...sound(m, 3), ...silence(4)]);
    expect(gradeFrames(detached, free).pass).toBe(false);
  });

  it("knows a take that has every note from one that may go on", () => {
    const complete = (notes, opts) => SG.segment(sing(notes, opts), TARGET).complete;
    for (const gap of [0, 1]) {
      expect(complete(CORRECT, { gap })).toBe(true);
      for (let n = 1; n < CORRECT.length; n++) expect(complete(CORRECT.slice(0, n), { gap }), `${n} notes, gap ${gap}`).toBe(false);
    }
  });

  it("does not take a lost frame for a new note, or a held repeat for a missing one", () => {
    const held = [...sound(60, 6), ...sound(62, 3), ...silence(1), ...sound(62, 3), ...silence(1), ...sound(62, 5)];
    expect(SG.segment(held, { midis: [60, 62, 64, 62] }).complete).toBe(false);
    const smooth = (midis) => SG.segment(sing(midis.map((m) => [m, 1]), { gap: 0 }), { midis }).complete;
    expect(smooth([60, 60, 62, 64])).toBe(true);
    expect(smooth([60, 62, 64, 64])).toBe(false);
  });
});

describe("a take played on the piano", () => {
  const play = (notes) => {
    let at = 0;
    return notes.map(([midi, beats]) => { const note = { midi, onsetMs: at }; at += beats * 500; return note; });
  };
  const gradePlayed = (notes, target = TARGET) => SG.grade(SG.fit(play(notes), target), target);
  const insert = (i, note) => [...CORRECT.slice(0, i), note, ...CORRECT.slice(i)];

  it.each([
    [0, "an extra note before note 1", true],
    [1, "an extra note after note 1", true],
    [2, "an extra note after note 2", true],
    [4, "an extra note after note 4", true],
    [5, "an extra note after note 5", false],
  ])("counts an extra note at %i as one mistake and says where", (i, where, pass) => {
    const g = gradePlayed(insert(i, [63, 1]));
    expect(g.pitch).toEqual({ matched: 5, total: 5, score: 0.8 });
    expect(g.feedback).toBe(`Rhythm matched; ${where}.`);
    expect(g.pass).toBe(pass);
  });

  it("lands on a last note played twice, but still counts the slip", () => {
    const g = gradePlayed([...CORRECT, [60, 1]]);
    expect(g.pitch.score).toBe(0.8);
    expect(g.finalOk).toBe(true);
    expect(g.pass).toBe(true);
  });

  it.each([0, 1, 2, 3])("counts missing note %i as one mistake", (i) => {
    const g = gradePlayed(CORRECT.filter((_, k) => k !== i));
    expect(g.pitch.matched).toBe(4);
    expect(g.perNote.map((p) => p.unsung)).toEqual(CORRECT.map((_, k) => k === i));
    expect(g.feedback).toBe(`Note ${i + 1} was not heard.`);
    expect(g.rhythm.matched).toBe(3);
    expect(g.pass).toBe(true);
  });

  it("fails without the last note", () => {
    expect(gradePlayed(CORRECT.slice(0, -1)).pass).toBe(false);
  });

  it("marks the rhythm whatever the number of notes", () => {
    const bad = [[60, 3], [62, 1], [64, 1], [62, 3], [60, 1]];
    expect(gradePlayed(bad).pass).toBe(false);
    const more = gradePlayed([...bad, [60, 1]]);
    expect(more.rhythm.score).toBeLessThan(0.75);
    expect(more.pass).toBe(false);
  });

  it("counts wrong lengths elsewhere when a note is extra or missing", () => {
    const target = { midis: [60, 62, 64, 65, 67, 60], durations: [1, 1, 1, 1, 1, 1] };
    expect(gradePlayed([[60, 1], [62, 3], [64, 1], [65, 0.3], [67, 1], [60, 1]], target).pass).toBe(false);
    expect(gradePlayed([[60, 1], [62, 1.5], [70, 1.5], [64, 1], [65, 0.3], [67, 1], [60, 1]], target).pass).toBe(false);
    expect(gradePlayed([[60, 1], [62, 3], [65, 0.3], [67, 1], [60, 1]], target).pass).toBe(false);
  });

  it("fails notes struck all at once", () => {
    const chord = SG.fit(TARGET.midis.map((midi) => ({ midi, onsetMs: 0 })), TARGET);
    expect(SG.grade(chord, TARGET).pass).toBe(false);
  });

  it("names the notes after the last one played as missing", () => {
    const target = { midis: [72, 69, 71, 69], durations: [1, 1, 1, 1] };
    expect(gradePlayed([[72, 1], [69, 1]], target).perNote.map((p) => p.unsung)).toEqual([false, false, true, true]);
  });

  it.each([1, 2])("takes a slip to another octave as the extra note, before or after the right one (%i)", (at) => {
    const g = gradePlayed(insert(at, [74, 0.1]));
    expect(g.extras.map((e) => e.midi)).toEqual([74]);
    expect(g.feedback).not.toContain("octave");
  });

  it("does not credit the phrase to someone who plays every key", () => {
    const g = gradePlayed(Array.from({ length: 40 }, (_, k) => [55 + (k % 12), 0.25]));
    expect(g.pitch.score).toBe(0);
    expect(g.pass).toBe(false);
  });

  it("marks wrong notes in the right places as wrong, not as missing", () => {
    const g = gradePlayed([[60, 1], [62, 1], [65, 2], [62, 1], [60, 2]]);
    expect(g.extras).toEqual([]);
    expect(g.feedback).toBe("Rhythm matched; note 3 was too high.");
  });
});

describe("interval tolerance", () => {
  const sing = (midis) => SG.grade({ notes: midis.map((midi, i) => ({ midi, onsetMs: i * 500 })) }, { midis: [60, 64] });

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

  it("keeps the credit for a failed set below a pass, and for a passed one at it", () => {
    const set = (...quality) => SG.gradePhrases(quality.map((q) => ({ correct: q >= 0.8, quality: q })));
    expect(set(1, 1, 1, 0.79)).toMatchObject({ pass: false, quality: 0.79 });
    expect(set(0.8, 0, 0.8, 0.8, 0.8)).toMatchObject({ pass: true, quality: 0.8 });
  });

  it("fails when too few phrases are correct", () => {
    expect(SG.gradePhrases(phrases(true, false, false, true, true)).pass).toBe(false);
  });

  it("fails an empty take", () => {
    expect(SG.gradePhrases([]).pass).toBe(false);
  });
});
