// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/aural/stimulus.js - the musical material contextual aural questions
 * play.
 *
 * A question that asks about music in context (its key, metre, dynamics,
 * cadence, texture...) draws a stimulus from here rather than playing a scale
 * or a click. A stimulus is { score, facts, source }: a score for
 * content/aural/performance.js, the musical facts a question may ask about,
 * and where the notes came from - a generated phrase, or a public-domain
 * excerpt from content/aural/excerpts.js.
 *
 * Questions move through four stages:
 *   introduce    - one feature exaggerated in a short generated phrase
 *   discriminate - the same generated phrase twice, differing in that feature
 *   generalise   - varied generated phrases
 *   transfer     - real excerpts, where several features coexist
 * A question records its stage and stimulus class in meta.stimulus, and the
 * stage mix shifts towards real music as the grade rises.
 *
 * Default export: the module's API object.
 */
import R from "../../core/rng.js";
import audio from "../../audio.js";
import phraseEngine from "./phrase-engine.js";
import performance from "./performance.js";
import excerpts from "./excerpts.js";

// Keys whose major and minor forms both have a signature of at most four
// accidentals, so a major/minor question can draw both modes from the same
// tonics and register cannot give the answer away.
const PARALLEL_TONICS = ["C", "G", "D", "A", "E", "F"];
const MAJOR_KEYS = ["C", "G", "D", "A", "F", "Bb", "Eb"];
const MINOR_KEYS = ["A", "E", "B", "D", "G", "C", "F#"];

const STAGES = ["introduce", "discriminate", "generalise", "transfer"];

// Weights for [introduce, discriminate, generalise, transfer] by grade.
function stageWeights(grade) {
  if (grade <= 1) return [0.2, 0.25, 0.25, 0.3];
  if (grade <= 3) return [0, 0.2, 0.4, 0.4];
  if (grade <= 5) return [0, 0.1, 0.35, 0.55];
  return [0, 0.05, 0.3, 0.65];
}

// The stage for one question. `allowed` lists the stages the family offers;
// transfer is only offered when an excerpt fits, and comes up `realShare` as often.
function chooseStage(rng, grade, allowed, realShare = 1) {
  const weights = stageWeights(grade);
  const offered = STAGES.filter((s) => allowed.indexOf(s) !== -1);
  if (!offered.length) throw new Error("No stage offered");
  const weightOf = (s) => weights[STAGES.indexOf(s)] || 0.0001;
  const others = offered.filter((s) => s !== "transfer");
  // The other stages share out what real music gives up.
  const given = others.length < offered.length ? weightOf("transfer") * (1 - realShare) : 0;
  const scale = 1 + given / others.reduce((sum, s) => sum + weightOf(s), 0);
  return rng.pickWeighted(offered, (s) => (s === "transfer" ? weightOf(s) - given : weightOf(s) * scale));
}

function phrase(rng, spec) {
  const p = phraseEngine.generatePhrase(rng, Object.assign({
    keys: MAJOR_KEYS, minorKeys: MINOR_KEYS, mode: "either",
    metre: rng.pick(["2/4", "3/4", "4/4", "6/8"]), bars: 4, cadence: "perfect",
  }, spec));
  return Object.assign(generated(p), { facts: p });
}

function generated(score) {
  return { score, source: { kind: "generated" } };
}

// Scores played end to end, each starting at the bar after the last ends.
function joinScores(scores) {
  const events = [];
  let offset = 0;
  scores.forEach(function (s) {
    s.events.forEach((e) => events.push(Object.assign({}, e, { at: e.at + offset })));
    offset += s.bars * s.beatsPerBar * s.beatUnit;
  });
  return { beatsPerBar: scores[0].beatsPerBar, beatUnit: scores[0].beatUnit, events };
}

// The tune of a score: its melody events in order.
const melodyOf = (score) => score.events.filter((e) => e.voice === "melody");

// The stimulus fields of a question's meta.
function meta(stage, stim, cls) {
  const source = stim ? stim.source : { kind: "generated" };
  return { stimulus: { class: cls || "contextual", stage, source: source.kind,
    excerptId: source.kind === "excerpt" ? source.excerpt.id : undefined } };
}

// An excerpt at its composer's tempo (build.py gives a conventional one for its
// tempo word when no metronome mark is printed), or the fastest that can be followed. Where the
// tempo is asked about, every excerpt leaves room to hurry, so that its speed is no clue.
function excerptTempo(ex, tempoAsked = false) {
  return { bpm: excerpts.speed(ex, tempoAsked || ex.facts.tempoChange?.change === "accel") };
}

// The loudness a change starting at `level` rises (`up`) or falls to.
function changeTarget(level, up) {
  if (up) return level === "f" ? "ff" : "f";
  return level === "p" ? "pp" : "p";
}

// How to play an excerpt's dynamics fact: a sudden change jumps to its
// marked level, a gradual one moves a step past where it started.
function excerptDynamics(d) {
  if (!d) return { level: "mf" };
  if (!d.change) return { level: d.level };
  const to = d.change === "sudden" ? d.to : changeTarget(d.level, d.change === "cresc");
  return { level: d.level, change: d.change, to, from: d.from || 0 };
}

// An excerpt played as its score marks it. `articulation` supplies one where the
// score marks none.
function excerptPerf(ex, { articulation = () => "legato", tempoAsked = false } = {}) {
  const { tempoChange: t, dynamics, articulation: marked } = ex.facts;
  return {
    tempo: { ...excerptTempo(ex, tempoAsked), ...(t && { change: t.change, from: t.from || 0, amount: 0.4 }) },
    articulation: marked || articulation(),
    dynamics: excerptDynamics(dynamics),
  };
}

// Two phrases from one seed, identical in everything but the overrides.
function twins(rng, base, overridesA, overridesB) {
  const seed = "twin-" + rng.int(0, 1e9);
  const a = phrase(R.create(seed), Object.assign({}, base, overridesA));
  const b = phrase(R.create(seed), Object.assign({}, base, overridesB));
  return [a, b];
}

// The stages a question may use: `stages`, plus transfer when there are
// enough matching excerpts that one is not heard every few questions.
const MIN_TRANSFER_POOL = 6;
function withTransfer(stages, pool) {
  return pool.length >= MIN_TRANSFER_POOL ? stages.concat(["transfer"]) : stages;
}

// An excerpt chosen so that each answer is equally likely, however unevenly
// the corpus covers them (real music has far more perfect cadences than
// interrupted ones, say). An answer heard in fewer than MIN_PER_ANSWER
// pieces is left out while any answer has enough, so it cannot be learnt by
// recognising the music: overlapping excerpts of one piece count once.
const MIN_PER_ANSWER = 3;
const pieces = (pool) => new Set(pool.map((ex) => ex.provenance.file)).size;
function pickByAnswer(rng, pool, answerOf, fewest = MIN_PER_ANSWER) {
  const all = [...byAnswer(pool, answerOf).values()];
  const deep = all.filter((list) => pieces(list) >= fewest);
  return rng.pick(rng.pick(deep.length ? deep : all));
}
// The answers heard in at least `fewest` pieces.
function answersHeard(pool, answerOf, fewest = MIN_PER_ANSWER) {
  return [...byAnswer(pool, answerOf)].filter(([, list]) => pieces(list) >= fewest).map(([answer]) => answer);
}
// Whether every one of `answers` is heard in enough pieces. Where one is not, real
// music would rule it out, so a question offering it has to be composed.
function coversAnswers(pool, answerOf, answers, fewest) {
  const heard = answersHeard(pool, answerOf, fewest);
  return answers.every((answer) => heard.includes(answer));
}
// How much of its usual share real music should have, so that no piece comes round often enough
// for its answer to be learnt by recognising it. The answer heard in fewest pieces sets it
// for all of them, as real music would otherwise hint at the answers it gives more often.
const PLENTY = 30;
function realShare(pool, answerOfs, fewest = MIN_PER_ANSWER) {
  const counts = answerOfs.flatMap((answerOf) => [...byAnswer(pool.filter((ex) => answerOf(ex) != null), answerOf).values()].map(pieces))
    .filter((n) => n >= fewest);
  return Math.min(1, ...counts.map((n) => n / PLENTY));
}
// An excerpt for a question about several things at once: `answerOfs` has a function
// for each, giving null for an excerpt that does not answer it. The excerpts are
// weighted until the answers to each are as near equally likely as the pool allows,
// leaving out those heard in too few pieces while others remain.
function pickBalanced(rng, pool, answerOfs) {
  const heard = answerOfs.map((answerOf) => answersHeard(pool, answerOf));
  const deep = pool.filter((ex) => answerOfs.every((answerOf, i) => answerOf(ex) == null || heard[i].includes(answerOf(ex))));
  const offered = deep.length ? deep : pool;
  const weights = new Map(offered.map((ex) => [ex, 1]));
  const weigh = (list) => list.reduce((sum, ex) => sum + weights.get(ex), 0);
  const groups = answerOfs.map((answerOf) => [...byAnswer(offered.filter((ex) => answerOf(ex) != null), answerOf).values()]);
  for (let pass = 0; pass < BALANCING_PASSES; pass++) {
    for (const lists of groups) {
      const even = weigh(lists.flat()) / lists.length;
      for (const list of lists) {
        const scale = even / weigh(list);
        list.forEach((ex) => weights.set(ex, weights.get(ex) * scale));
      }
    }
  }
  return rng.pickWeighted(offered, (ex) => weights.get(ex));
}
const BALANCING_PASSES = 20;
function byAnswer(pool, answerOf) {
  const heard = new Map();
  for (const ex of pool) {
    const answer = answerOf(ex);
    if (heard.has(answer)) heard.get(answer).push(ex); else heard.set(answer, [ex]);
  }
  return heard;
}

function excerptStimulus(ex) {
  return { score: excerpts.score(ex), facts: ex.facts, source: { kind: "excerpt", excerpt: ex } };
}

function playable(stimulus, perf) {
  const rendered = performance.render(stimulus.score, perf);
  return function () { audio.events(rendered, 1); };
}

const SEQUENCE_GAP_SEC = 1;

// Performances one after another with a short silence between.
function playableSequence(parts) {
  const all = [];
  let offset = 0;
  parts.forEach(function (part) {
    const rendered = performance.render(part.stimulus.score, part.perf);
    rendered.forEach((e) => all.push(Object.assign({}, e, { at: e.at + offset })));
    offset += performance.end(rendered) + SEQUENCE_GAP_SEC;
  });
  return function () { audio.events(all, 1); };
}

// The excerpt's credit and score, in explanations only, never a prompt, where a
// composer's name could give away a style or period answer.
function credit(stimulus) {
  if (!stimulus || stimulus.source.kind !== "excerpt") return "";
  return creditWithScore(stimulus.source.excerpt);
}

// An excerpt's credit with its printed score, folded away, which ui/printed-score.js draws.
function creditWithScore(ex, note) {
  return `${excerpts.credit(ex, note)}<details class="printed-score" data-excerpt="${ex.id}"><summary>See the score</summary></details>`;
}

const api = { PARALLEL_TONICS, MAJOR_KEYS, MINOR_KEYS, chooseStage, phrase, generated, joinScores, meta, excerptTempo, changeTarget,
  excerptDynamics, excerptPerf, twins, excerptStimulus, withTransfer, pickByAnswer, pickBalanced, answersHeard, coversAnswers, realShare, melodyOf,
  excerpts, playable, playableSequence, credit, creditWithScore };

export default api;
