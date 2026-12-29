// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";

const { rhythmGrade, content, topics, rng } = globalThis.MTT;
const { detectOnsets, gradeClap, gradeTaps, scoreAccents, strongByVelocity, toIOIs } = rhythmGrade;

// Build a synthetic energy envelope: a flat noise floor with sharp triangular
// spikes at the given onset times (ms), spaced hopMs apart.
function envelopeWithOnsets(onsetMs, opts) {
  opts = opts || {};
  const hopMs = opts.hopMs || 16;
  const durationMs = opts.durationMs || (Math.max.apply(null, onsetMs) + 300);
  const noise = opts.noise != null ? opts.noise : 0.004;
  const peak = opts.peak != null ? opts.peak : 1.0;
  const spikeFrames = opts.spikeFrames != null ? opts.spikeFrames : 3;
  const n = Math.ceil(durationMs / hopMs);
  const frames = new Array(n).fill(noise);
  for (const t of onsetMs) {
    const c = Math.round(t / hopMs);
    for (let d = -spikeFrames; d <= spikeFrames; d++) {
      const i = c + d;
      if (i < 0 || i >= n) continue;
      const v = peak * (1 - Math.abs(d) / (spikeFrames + 1));
      if (v > frames[i]) frames[i] = v;
    }
  }
  return { frames, hopMs };
}

describe("toIOIs", () => {
  it("returns successive differences", () => {
    expect(toIOIs([0, 100, 250, 400])).toEqual([100, 150, 150]);
  });
  it("empty for fewer than two timestamps", () => {
    expect(toIOIs([5])).toEqual([]);
    expect(toIOIs([])).toEqual([]);
  });
});

describe("detectOnsets", () => {
  it("finds one onset per spike, near the true time", () => {
    const truth = [100, 500, 900, 1300];
    const { frames, hopMs } = envelopeWithOnsets(truth);
    const onsets = detectOnsets(frames, { hopMs });
    expect(onsets.length).toBe(truth.length);
    onsets.forEach((o, i) => expect(Math.abs(o - truth[i])).toBeLessThanOrEqual(hopMs * 2));
  });

  it("returns nothing for pure silence", () => {
    const frames = new Array(120).fill(0.003);
    expect(detectOnsets(frames, { hopMs: 16 })).toEqual([]);
  });

  it("keeps unaccented claps a tenth as loud as the accented downbeats", () => {
    const accented = envelopeWithOnsets([100, 900], { peak: 1.0, durationMs: 1800 });
    const soft = envelopeWithOnsets([300, 500, 700, 1100, 1300, 1500], { peak: 0.1, durationMs: 1800 });
    const frames = accented.frames.map((v, i) => Math.max(v, soft.frames[i]));
    expect(detectOnsets(frames, { hopMs: 16 })).toHaveLength(8);
  });

  it("empty input yields empty output", () => {
    expect(detectOnsets([], {})).toEqual([]);
  });

  it("refractory period suppresses a decay ripple", () => {
    // A single clap with a small secondary bump 30ms later (below refractory).
    const { frames, hopMs } = envelopeWithOnsets([200]);
    const rippleFrame = Math.round(230 / hopMs);
    frames[rippleFrame] = Math.max(frames[rippleFrame], 0.5);
    const onsets = detectOnsets(frames, { hopMs, refractoryMs: 90 });
    expect(onsets.length).toBe(1);
  });

  it("resolves well-separated claps even when close to the refractory gap", () => {
    const truth = [200, 400, 600];
    const { frames, hopMs } = envelopeWithOnsets(truth);
    const onsets = detectOnsets(frames, { hopMs, refractoryMs: 120 });
    expect(onsets.length).toBe(3);
  });
});

describe("gradeClap", () => {
  it("passes an exact rhythm reproduction", () => {
    const target = [500, 500, 500]; // four even claps
    const onsets = [0, 500, 1000, 1500];
    const r = gradeClap(target, onsets);
    expect(r.countOk).toBe(true);
    expect(r.score).toBe(1);
    expect(r.pass).toBe(true);
  });

  it("is tempo-independent: same rhythm clapped faster still passes", () => {
    const target = [500, 250, 250]; // long-short-short
    const onsets = [0, 400, 600, 800]; // same ratios, faster
    const r = gradeClap(target, onsets);
    expect(r.pass).toBe(true);
  });

  it("fails a wrong rhythm (even claps against long-short-short)", () => {
    const target = [500, 250, 250];
    const onsets = [0, 400, 800, 1200]; // all equal gaps
    const r = gradeClap(target, onsets);
    expect(r.pass).toBe(false);
    expect(r.score).toBeLessThan(0.75);
  });

  it("penalises an extra clap and never passes on wrong count", () => {
    const target = [500, 500, 500];
    const onsets = [0, 500, 1000, 1500, 2000]; // one clap too many
    const r = gradeClap(target, onsets);
    expect(r.countOk).toBe(false);
    expect(r.pass).toBe(false);
    expect(r.feedback).toMatch(/too many/i);
  });

  it("reports no claps detected", () => {
    const r = gradeClap([500, 500], []);
    expect(r.detectedOnsets).toBe(0);
    expect(r.feedback).toMatch(/no claps/i);
    expect(r.pass).toBe(false);
  });

  it("end-to-end: detect then grade a synthetic clap-back", () => {
    const target = [600, 300, 300]; // crotchet, two quavers (ms)
    const { frames, hopMs } = envelopeWithOnsets([120, 720, 1020, 1320]);
    const onsets = detectOnsets(frames, { hopMs });
    const r = gradeClap(target, onsets);
    expect(r.pass).toBe(true);
  });
});

const onsetsOf = (gaps) => gaps.reduce((onsets, gap) => onsets.concat(onsets[onsets.length - 1] + gap), [0]);
const without = (list, i) => list.filter((_, k) => k !== i);

describe("gradeClap with one slip", () => {
  const GAPS = [500, 500, 250, 250, 500, 500, 500];
  const exact = onsetsOf(GAPS);
  const end = exact[exact.length - 1];

  it.each([["before", [-900, ...exact]], ["after", [...exact, end + 900]], ["on both sides of", [-900, ...exact, end + 900]]])(
    "ignores a sound well %s an exact rhythm, and says so", (_, onsets) => {
      const r = gradeClap(GAPS, onsets);
      expect(r).toMatchObject({ pass: true, matched: 7, score: 1, quality: 1, extras: [], missed: [] });
      expect(r.detectedOnsets).toBe(8);
      expect(r.feedback).toMatch(/ignored/);
    });

  it.each(exact.map((_, i) => i))("names a missed clap and takes off one gap for it (%i)", (i) => {
    const r = gradeClap(GAPS, without(exact, i));
    expect(r.missed).toEqual([i]);
    expect(r.score).toBeCloseTo(6 / 7);
    expect(r.feedback).toBe(`Too few claps (7 for 8): note ${i + 1} was missed.`);
    expect(r.pass).toBe(false);
  });

  it.each(exact.map((_, i) => i))("names an extra clap and takes off one gap for it (%i)", (i) => {
    const r = gradeClap(GAPS, [...exact, exact[i] + (GAPS[i] || 500) / 2]);
    expect(r.extras).toEqual([{ after: i }]);
    expect(r.score).toBeCloseTo(6 / 7);
    expect(r.feedback).toBe(`Too many claps (9 for 8): an extra clap after note ${i + 1}.`);
    expect(r.pass).toBe(false);
  });

  it("finds a missed clap in a take with a stray sound", () => {
    const r = gradeClap(GAPS, [-900, ...without(exact, 3)]);
    expect(r.missed).toEqual([3]);
    expect(r.strays).toBe(1);
    expect(r.score).toBeCloseTo(6 / 7);
  });

  it("counts a clap close to the rhythm as extra, not as a noise", () => {
    expect(gradeClap(GAPS, [...exact, end + 500])).toMatchObject({ strays: 0, extras: [{ after: 7 }], pass: false });
  });

  it("does not guess where the slips were in a take that hardly matches", () => {
    const r = gradeClap(GAPS, [0, 100, 900, 1000, 1100, 2400]);
    expect(r.score).toBeLessThan(0.5);
    expect(r.feedback).toMatch(/^Too few claps \(\d for 8\); clap every note\./);
  });

  it("fails a clap in the wrong place, though the number of claps is right", () => {
    const r = gradeClap([500, 500, 500, 500, 250, 250, 500, 500], [0, 1000, 1250, 1500, 2000, 2250, 2500, 3000, 3500]);
    expect(r).toMatchObject({ countOk: true, pass: false, missed: [1], extras: [{ after: 2 }] });
    expect(r.feedback).toBe("An extra clap after note 3; note 2 was missed.");
  });

  it("does not take the first clap for a noise when the rest would fit at another speed", () => {
    const r = gradeClap([1000, 500, 500], [0, 1000, 1500, 1750, 2000]);
    expect(r).toMatchObject({ pass: false, strays: 0, detectedOnsets: 5 });
  });

  it("calls a last clap that comes late a gap out of time, not a missed clap and a noise", () => {
    const r = gradeClap(GAPS, [...exact.slice(0, -1), end + 1200]);
    expect(r).toMatchObject({ pass: false, strays: 0, missed: [], extras: [], matched: 6 });
    expect(r.feedback).toMatch(/^6 of 7 gaps in time/);
  });

  it("fails a take nearer to another rhythm, and credits the gaps they share", () => {
    const asked = [500, 500, 750];
    const even = onsetsOf([500, 500, 500]);
    expect(gradeClap(asked, even).pass).toBe(true);
    expect(gradeClap(asked, even, { others: [[500, 500, 500]] })).toMatchObject({ pass: false, score: 2 / 3 });
    expect(gradeClap(asked, onsetsOf([520, 480, 740]), { others: [[500, 500, 500]] }).pass).toBe(true);
  });

  it("gives nothing for claps all at once", () => {
    expect(gradeClap(GAPS, exact.map(() => 0))).toMatchObject({ score: 0, quality: 0, pass: false });
  });
});

describe("any rhythm or pulse the app sets", () => {
  function tasks(type) {
    const found = [];
    topics.list(content).forEach((topic) => topic.objectives.forEach(({ id }) => {
      if (!/^aural-rhythm.*[.]perform[.]/.test(id)) return;
      for (let i = 0; i < 12; i++) {
        const { micTask } = topic.questions.forObjective(id, rng.create(`slip-${i}`));
        if (micTask && micTask.type === type) found.push({ id, task: micTask });
      }
    }));
    return found;
  }

  it("costs a clapped rhythm about one gap for a slip, and nothing for a noise", () => {
    const claps = tasks("clap");
    expect(new Set(claps.map((c) => c.id)).size).toBeGreaterThan(3);
    claps.forEach(({ id, task: { targetIOIs, others } }) => {
      const gradeTake = (take) => gradeClap(targetIOIs, take, { others });
      const exact = onsetsOf(targetIOIs);
      const total = targetIOIs.length;
      const apart = 2 * Math.max(...targetIOIs);
      const at = `${id} ${targetIOIs}`;
      [[-apart, ...exact], [...exact, exact[total] + apart]].forEach((take) => expect(gradeTake(take).pass, at).toBe(true));
      exact.forEach((onset, i) => {
        const slips = [without(exact, i)];
        if (i < total) slips.push([...exact, onset + targetIOIs[i] / 2]);
        slips.forEach((take) => {
          const r = gradeTake(take);
          expect(r.score, at).toBeGreaterThanOrEqual((total - 1) / total - 1e-9);
          expect(r.pass, at).toBe(false);
          expect(r.quality, at).toBeLessThan(0.8);
        });
      });
    });
  });

  // The wrong rhythms are those the task lists, and its own with two neighbouring notes
  // swapped or the shortest unit of time moved between them.
  it("fails any other rhythm of as many notes, clapped exactly at any speed", () => {
    const claps = tasks("clap");
    const unitOf = (gaps) => [1, 2, 3].map((k) => Math.min(...gaps) / k)
      .find((unit) => gaps.every((gap) => Math.abs(gap / unit - Math.round(gap / unit)) < 0.01));
    const nearMisses = (gaps) => gaps.slice(1).flatMap((_, i) => [
      gaps.map((g, k) => (k === i ? gaps[i + 1] : k === i + 1 ? gaps[i] : g)),
      ...[unitOf(gaps), -unitOf(gaps)].map((by) => gaps.map((g, k) => g + (k === i ? by : k === i + 1 ? -by : 0))),
    ]).filter((r) => Math.min(...r) > 1);
    let tried = 0;
    claps.forEach(({ id, task: { targetIOIs, others } }) => {
      const wrong = [...others, ...nearMisses(targetIOIs)];
      const inProportion = (gaps) => gaps.every((gap, i) => Math.abs(gap * targetIOIs[0] - targetIOIs[i] * gaps[0]) < 1);
      expect(gradeClap(targetIOIs, onsetsOf(targetIOIs), { others }).pass, id).toBe(true);
      wrong.filter((gaps) => !inProportion(gaps)).forEach((gaps) => [0.75, 1, 1.4].forEach((speed) => {
        tried++;
        const r = gradeClap(targetIOIs, onsetsOf(gaps.map((gap) => gap * speed)), { others });
        expect(r.pass, `${id}: ${gaps} for ${targetIOIs}`).toBe(false);
        expect(r.quality, `${id}: ${gaps} for ${targetIOIs}`).toBeLessThan(0.8);
      }));
    });
    expect(tried).toBeGreaterThan(100);
  });

  it("needs a pulse kept to its end, but not from its first beat", () => {
    tasks("pulse").forEach(({ id, task: { totalBeats, beatMs } }) => {
      const beats = Array.from({ length: totalBeats }, (_, i) => 40 + i * beatMs);
      const grade = (taps) => gradeTaps({ taps, targetBeatMs: beatMs, startMs: 40, totalBeats });
      expect(grade(beats.slice(1)), id).toMatchObject({ pass: true, quality: 1 });
      expect(grade(beats.slice(2, -1)).pass, id).toBe(true);
      const half = grade(beats.slice(0, totalBeats / 2));
      expect(half.pass, id).toBe(false);
      expect(half.quality, id).toBeLessThanOrEqual(0.5);
    });
  });

  it("leaves a steady pulse passing, with the slip named", () => {
    const pulses = tasks("pulse");
    expect(new Set(pulses.map((p) => p.id)).size).toBeGreaterThan(2);
    pulses.forEach(({ id, task }) => {
      const taps = Array.from({ length: task.totalBeats }, (_, i) => 40 + i * task.beatMs);
      const strong = taps.map((_, i) => i % task.beatsPerBar === 0);
      const grade = (t, accents) => gradeTaps({ taps: t, accents: task.gradeAccents === false ? null : accents,
        targetBeatMs: task.beatMs, startMs: 40, totalBeats: task.totalBeats, beatsPerBar: task.gradeAccents === false ? null : task.beatsPerBar });
      taps.forEach((tap, i) => {
        const at = `${id} beat ${i + 1} of ${taps.length}`;
        const inside = i > 0 && i < taps.length - 1;
        if (inside) {
          const missed = grade(without(taps, i), without(strong, i));
          expect(missed.pass, at).toBe(true);
          expect(missed.feedback, at).toMatch(/1 missed tap/);
        }
        const doubled = grade([...taps.slice(0, i + 1), tap + task.beatMs / 2, ...taps.slice(i + 1)], [...strong.slice(0, i + 1), false, ...strong.slice(i + 1)]);
        expect(doubled.pass, at).toBe(true);
        expect(doubled.feedback, at).toMatch(/1 extra tap/);
      });
    });
  });
});

describe("scoreAccents", () => {
  it("scores 1 when accents fall exactly on every downbeat", () => {
    // beatsPerBar 2, accent on taps 0,2,4,...
    const accents = [true, false, true, false, true, false];
    expect(scoreAccents(accents, 2)).toBe(1);
  });
  it("tolerates a phase offset (accent starting on the second tap)", () => {
    const accents = [false, true, false, true, false, true];
    expect(scoreAccents(accents, 2)).toBe(1);
  });
  it("returns 0 when nothing was accented", () => {
    expect(scoreAccents([false, false, false, false], 2)).toBe(0);
  });
  it("scores poorly for random accents", () => {
    const accents = [true, true, false, true, true, false];
    expect(scoreAccents(accents, 3)).toBeLessThan(1);
  });
  it("does not let unaccented taps carry a lone accent", () => {
    const accents = Array.from({ length: 16 }, (_, i) => i === 0);
    expect(scoreAccents(accents, 4)).toBeCloseTo(0.4, 5);
  });
  it("fails a two-beat accent pattern in 3/4", () => {
    const accents = Array.from({ length: 12 }, (_, i) => i % 2 === 0);
    expect(scoreAccents(accents, 3)).toBeCloseTo(0.4, 5);
  });
});

describe("gradeTaps", () => {
  function evenTaps(period, count, accentEvery) {
    const taps = [];
    const accents = [];
    for (let i = 0; i < count; i++) {
      taps.push(i * period);
      accents.push(accentEvery ? i % accentEvery === 0 : false);
    }
    return { taps, accents };
  }

  it("passes a steady, on-tempo, correctly-accented pulse", () => {
    const { taps, accents } = evenTaps(600, 8, 2);
    const r = gradeTaps({ taps, accents, targetBeatMs: 600, beatsPerBar: 2 });
    expect(r.tempoStability).toBeGreaterThan(0.9);
    expect(r.tempoAccuracy).toBeGreaterThan(0.9);
    expect(r.accent).toBe(1);
    expect(r.pass).toBe(true);
    expect(Math.round(r.bpm)).toBe(100);
  });

  it("fails an erratic pulse on tempo stability", () => {
    const taps = [0, 600, 700, 1500, 1550, 2400];
    const r = gradeTaps({ taps, targetBeatMs: 600 });
    expect(r.tempoStability).toBeLessThan(0.5);
    expect(r.pass).toBe(false);
    expect(r.feedback).toMatch(/uneven/i);
  });

  it("marks tempo inaccurate when tapping a different speed", () => {
    const { taps } = evenTaps(300, 8); // twice as fast as target
    const r = gradeTaps({ taps, targetBeatMs: 600 });
    expect(r.tempoStability).toBeGreaterThan(0.9); // steady, just wrong speed
    expect(r.tempoAccuracy).toBe(0);
    expect(r.pass).toBe(false);
  });

  it("requires enough taps", () => {
    const r = gradeTaps({ taps: [0, 600] });
    expect(r.pass).toBe(false);
    expect(r.feedback).toMatch(/not enough/i);
  });

  it("grades stability alone when no target or accents are given", () => {
    const { taps } = evenTaps(500, 6);
    const r = gradeTaps({ taps });
    expect(r.tempoAccuracy).toBeNull();
    expect(r.accent).toBeNull();
    expect(r.pass).toBe(true);
  });

  it("fails when the strong beat is never accented but graded", () => {
    const { taps, accents } = evenTaps(600, 8, 0); // accentEvery 0 -> no accents
    const r = gradeTaps({ taps, accents, targetBeatMs: 600, beatsPerBar: 2 });
    expect(r.accent).toBe(0);
    expect(r.pass).toBe(false);
  });

  describe("with slips", () => {
    const BEAT = 500;
    const pulse = (count, every = BEAT) => Array.from({ length: count }, (_, i) => i * every);
    const grade = (taps) => gradeTaps({ taps, targetBeatMs: BEAT, startMs: 0 });

    it.each([8, 12, 16])("takes a little off %i steady taps for one missed or doubled", (count) => {
      const steady = pulse(count);
      const missed = grade(without(steady, 3));
      expect(missed).toMatchObject({ pass: true, missed: 1, extra: 0, feedback: "Steady pulse, with 1 missed tap." });
      expect(missed.tempoStability).toBeCloseTo(1 - 1 / count);
      expect(missed.meanIOI).toBeCloseTo(BEAT);
      [60, 250, 440].forEach((later) => {
        const doubled = grade([...steady, steady[3] + later]);
        expect(doubled).toMatchObject({ pass: true, missed: 0, extra: 1, feedback: "Steady pulse, with 1 extra tap." });
        expect(doubled.tempoStability).toBeCloseTo(1 - 1 / count);
      });
    });

    it("finds the slip without a played pulse to compare with", () => {
      const strong = pulse(12).map((_, i) => i % 3 === 0);
      const r = gradeTaps({ taps: without(pulse(12), 4), accents: without(strong, 4), beatsPerBar: 3 });
      expect(r).toMatchObject({ pass: true, missed: 1, accent: 1 });
    });

    it.each([["first", 940], ["second", 1030]])("counts a beat tapped twice as strong if only the %s tap was", (_, strongAt) => {
      const weakAt = strongAt === 940 ? 1010 : 990;
      const taps = [...pulse(8).filter((t) => t !== 1000), strongAt, weakAt].sort((a, b) => a - b);
      const accents = taps.map((t) => t === strongAt || (t !== weakAt && t % 1000 === 0));
      expect(gradeTaps({ taps, accents, targetBeatMs: BEAT, startMs: 0, beatsPerBar: 2 })).toMatchObject({ pass: true, extra: 1, accent: 1 });
    });

    it("fails a steady beat with too many slips, without calling it uneven", () => {
      const r = grade(pulse(12).filter((_, i) => ![1, 3, 5].includes(i)));
      expect(r.pass).toBe(false);
      expect(r.feedback).toMatch(/steady, but with 3 missed taps/);
      expect(r.quality).toBeCloseTo(0.75);
    });

    it("says how much of the pulse was tapped when it stopped short", () => {
      const r = gradeTaps({ taps: pulse(4), targetBeatMs: BEAT, startMs: 0, totalBeats: 8 });
      expect(r.feedback).toMatch(/^You tapped for 4 of the 8 beats/);
      expect(gradeTaps({ taps: pulse(5), targetBeatMs: BEAT, startMs: 0, totalBeats: 8 }).pass).toBe(true);
    });

    it.each([["half", 2], ["double", 0.5]])("fails tapping at %s speed", (_, ratio) => {
      expect(grade(pulse(8, BEAT * ratio))).toMatchObject({ pass: false, quality: 0 });
    });

    it.each([
      ["alternating long and short", [0.7, 1.3, 0.7, 1.3, 0.7, 1.3, 0.7]],
      ["one long hesitation", [1, 1, 1, 1.5, 1, 1, 1]],
      ["wandering gaps", [1, 1.3, 0.8, 1.2, 0.7, 1.1, 0.8]],
    ])("calls %s uneven", (_, beats) => {
      const r = grade(onsetsOf(beats.map((b) => b * BEAT)));
      expect(r.pass).toBe(false);
      expect(r.feedback).toMatch(/uneven/i);
    });
  });

  describe("accents against the played pulse", () => {
    const BEAT = 600;
    const START = 40;
    function tapAlong(beatsPerBar, bars, accentOn, shiftMs = 0) {
      const taps = [];
      const accents = [];
      for (let i = 0; i < beatsPerBar * bars; i++) {
        taps.push(START + i * BEAT + shiftMs);
        accents.push(accentOn(i));
      }
      return { taps, accents };
    }
    function grade(beatsPerBar, attempt) {
      return gradeTaps({ ...attempt, targetBeatMs: BEAT, startMs: START, beatsPerBar });
    }

    it.each([2, 3, 4])("passes downbeat accents in %i/4, slightly behind the beat", (bpb) => {
      const r = grade(bpb, tapAlong(bpb, 4, (i) => i % bpb === 0, 70));
      expect(r.accent).toBe(1);
      expect(r.phase).toBeCloseTo(70 / BEAT, 5);
      expect(r.pass).toBe(true);
    });

    it("passes one missed downbeat in four bars of 4/4", () => {
      const r = grade(4, tapAlong(4, 4, (i) => i % 4 === 0 && i !== 8));
      expect(r.ok.accent).toBe(true);
      expect(r.pass).toBe(true);
    });

    it.each([2, 3, 4])("fails a single accent in %i/4", (bpb) => {
      const r = grade(bpb, tapAlong(bpb, 4, (i) => i === 0));
      expect(r.ok.accent).toBe(false);
      expect(r.pass).toBe(false);
    });

    it.each([3, 4])("fails accenting every other beat in %i/4", (bpb) => {
      const r = grade(bpb, tapAlong(bpb, 4, (i) => i % 2 === 0));
      expect(r.ok.accent).toBe(false);
      expect(r.pass).toBe(false);
    });

    it("fails accents on the second beat of each bar", () => {
      const r = grade(2, tapAlong(2, 4, (i) => i % 2 === 1));
      expect(r.accent).toBe(0);
      expect(r.pass).toBe(false);
    });

    it("judges accents by the beat they land on, not the tap count", () => {
      const attempt = tapAlong(3, 4, (i) => i % 3 === 0);
      const late = { taps: attempt.taps.slice(1), accents: attempt.accents.slice(1) };
      expect(grade(3, late).accent).toBe(1);
    });

    it("fails taps half a beat off the pulse", () => {
      const r = grade(2, tapAlong(2, 4, (i) => i % 2 === 0, BEAT / 2));
      expect(Math.abs(r.phase)).toBeCloseTo(0.5, 5);
      expect(r.ok.phase).toBe(false);
      expect(r.pass).toBe(false);
      expect(r.feedback).toMatch(/between the beats/);
    });

    it("needs at least two bars before grading accents", () => {
      const r = grade(4, tapAlong(4, 1.75, (i) => i % 4 === 0));
      expect(r.tapCount).toBe(7);
      expect(r.accent).toBe(0);
      expect(r.pass).toBe(false);
      expect(r.feedback).toMatch(/two bars/);
    });
  });
});

describe("strongByVelocity", () => {
  it("marks the harder taps strong", () => {
    expect(strongByVelocity([80, 50, 52, 49, 78, 51, 53, 50])).toEqual([true, false, false, false, true, false, false, false]);
  });

  it("is not thrown by one ghost tap far below the rest", () => {
    const v = [80, 50, 52, 8, 78, 51, 53, 50, 82, 49, 52, 51];
    expect(strongByVelocity(v)).toEqual(v.map((x) => x > 70));
  });

  it("splits an even strong-weak alternation", () => {
    expect(strongByVelocity([84, 30, 80, 28, 82, 31])).toEqual([true, false, true, false, true, false]);
  });

  it("finds no strong taps in an even touch", () => {
    expect(strongByVelocity([60, 64, 58, 66, 61, 63, 59, 65])).toEqual(Array(8).fill(false));
  });

  it("leaves taps without a velocity unmarked", () => {
    expect(strongByVelocity([null, 80, 50, null, 50, 52])).toEqual([false, true, false, false, false, false]);
  });
});

describe("grading tolerances", () => {
  it("gradeClap credits a gap within 28% of its scaled target and not beyond", () => {
    const target = [400, 400, 400, 400];
    expect(gradeClap(target, onsetsOf([400, 400, 400, 500])).matched).toBe(4);
    expect(gradeClap(target, onsetsOf([400, 400, 400, 600])).matched).toBe(3);
  });

  it("gradeTaps accepts a little unevenness but not much", () => {
    const wobbly = (d) => onsetsOf([0, 1, 2, 3, 4, 5, 6, 7].map((i) => 600 * (i % 2 ? 1 + d : 1 - d)));
    expect(gradeTaps({ taps: wobbly(0.07) }).ok.stability).toBe(true);
    expect(gradeTaps({ taps: wobbly(0.11) }).ok.stability).toBe(false);
  });

  it("gradeTaps accepts a tempo 12% off the target but not 15%", () => {
    const at = (period) => ({ taps: onsetsOf(Array(8).fill(period)), targetBeatMs: 600 });
    expect(gradeTaps(at(600 * 1.12)).ok.tempo).toBe(true);
    expect(gradeTaps(at(600 * 1.15)).ok.tempo).toBe(false);
  });
});
