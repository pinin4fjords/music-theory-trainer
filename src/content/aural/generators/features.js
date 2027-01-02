// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/aural/generators/features.js - question generators for the
 * aural-features strand: dynamics, articulation, tempo, tonality, texture,
 * structure, character and style.
 *
 * Every question here is about music in context, so each plays a harmonised
 * phrase or a public-domain excerpt (content/aural/stimulus.js), never a bare
 * scale. The feature asked about is set by the performance or is a fact of the
 * excerpt; every other parameter is drawn independently of the answer, so
 * tempo, register or loudness cannot give it away.
 *
 * Generators are built per grade, since the mix of generated and real music
 * shifts with the grade. Each takes the seeded rng and returns a Question
 * (see core/validate.js) whose meta.stimulus records its class and stage.
 */
import N from "../../../notation.js";
import M from "../../../music.js";
import helpers from "../../helpers.js";
import auralHelpers from "../helpers.js";
import melodyEngine from "../melody-engine.js";
import stimulus from "../stimulus.js";
import auralData from "../data.js";

const { pick, drawUntil, ended } = helpers;
const { auralChoices: choices, lineEvents } = auralHelpers;
const S = stimulus;
const { MULTI_PART_SPEC, PERIODS } = auralData;

const TEMPO_BPM = { slow: 60, moderate: 92, fast: 132 };

const { meta } = S;

// Performance settings unrelated to the question, drawn from the rng so
// they vary freely and never track the answer.
function freeTempo(rng) { return { bpm: rng.int(80, 116) }; }
const tempoOf = (rng, stim) => (stim.source.excerpt ? S.excerptTempo(stim.source.excerpt) : freeTempo(rng));
function freeArticulation(rng) { return pick(rng, ["legato", "detached"]); }
function freeLevel(rng) { return pick(rng, ["mp", "mf"]); }

// A short credit naming the excerpt, for the explanation (never the prompt,
// where a composer's name could give away a style or period answer).
function creditLine(stim) {
  const c = S.credit(stim);
  return c ? ` ${c}` : "";
}

// --- Dynamics ----------------------------------------------------------------

const LOUD = "Loud (forte)";
const QUIET = "Quiet (piano)";
const CRESC = "Getting louder (crescendo)";
const DIM = "Getting quieter (diminuendo)";
const SUDDEN_LOUDER = "Suddenly louder (subito forte)";
const SUDDEN_QUIETER = "Suddenly quieter (subito piano)";
const SUDDEN = "Sudden";
const GRADUAL = "Gradual";

// What a dynamics question may ask at each grade: loud or quiet ("level"),
// whether a change was sudden or gradual ("manner"), and which way a gradual
// change went ("direction"). The specification limits the Initial Grade to
// loud or quiet and Grades 1-3 to loud or quiet or a sudden or gradual
// change; from Grade 4 it names dynamics without limits.
const DYNAMICS_ASKS = Object.freeze({
  0: ["level"],
  1: ["level", "manner"],
  2: ["level", "manner"],
  3: ["level", "manner"],
  4: ["level", "direction", "manner"],
  5: ["level", "direction", "manner"],
  6: ["level", "direction", "manner"],
  7: ["level", "direction", "manner"],
  8: ["level", "direction", "manner"],
});

// Whether a grade's dynamics questions ask about changes, sudden or gradual.
const asksChange = (grade) => DYNAMICS_ASKS[grade].includes("manner");
const asksDirection = (grade) => DYNAMICS_ASKS[grade].includes("direction");

// Whether `d` ({ level, change }) answers a dynamics question at `grade`
// surely: a clear loud or quiet throughout, or a change the grade asks about.
function dynamicsKnown(d, grade) {
  if (!d) return false;
  return d.change ? asksChange(grade) : d.level === "p" || d.level === "f";
}

const isLoudLevel = (level) => level === "f" || level === "ff";

function levelExplanation(isLoud) {
  return isLoud
    ? `That was <b>forte</b> (${N.glyphBeside("forte")}): loud throughout. The marking appears where a loud passage begins.`
    : `That was <b>piano</b> (${N.glyphBeside("piano")}): quiet throughout. The marking appears where a quiet passage begins.`;
}

function changeExplanation(grow) {
  return `That was a <b>${grow ? "crescendo" : "diminuendo"}</b>: the music grew ${grow ? "louder" : "quieter"} <em>gradually</em> as the phrase went on (marked ${grow ? "<em>cresc.</em> or a widening hairpin " + N.glyphBeside("crescendo hairpin") : "<em>dim.</em>/<em>decresc.</em> or a narrowing hairpin " + N.glyphBeside("diminuendo hairpin")}), not in one sudden step.`;
}

function suddenExplanation(up) {
  return `That was a <b>sudden</b> change: partway through, at a bar line, the music jumped straight to ${up ? "loud" : "quiet"} with no build-up in between. A composer can ask for this with <em>${up ? "subito forte" : "subito piano"}</em> (<em>subito</em> is Italian for suddenly) or simply by writing the new marking.`;
}

// A change of loudness `d` ({ level, change, to }) described as sudden or
// gradual.
function mannerExplanation(d) {
  return d.change === "sudden" ? suddenExplanation(isLoudLevel(d.to)) : changeExplanation(d.change === "cresc");
}

// A change from `level` to `to`, sudden or gradual. A sudden change comes at
// the bar line nearest halfway.
function dynamicChange(rng, level, to, up, sudden) {
  return sudden
    ? { level, change: "sudden", to, from: 0.5 }
    : { level, change: up ? "cresc" : "dim", to, from: rng.pick([0, 0.25]) };
}

function levelQuestion(rng, grade) {
  const excerpts = S.excerpts.lasting("dynamics", (ex) => ["p", "f"].indexOf(ex.facts.dynamics.level) !== -1 && !ex.facts.dynamics.change);
  const allowed = S.withTransfer(["discriminate", "generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts);
  const answerOf = (e) => e.facts.dynamics.level;
  const stage = S.chooseStage(rng, grade, allowed, S.realShare(excerpts, [answerOf]));
  if (stage === "discriminate") {
    const [a, b] = S.twins(rng, {}, {}, {});
    const refLoud = rng.bool();
    const loud = rng.bool();
    const shared = { tempo: freeTempo(rng), articulation: freeArticulation(rng) };
    const ans = loud ? LOUD : QUIET;
    return {
      prompt: `Listen: first the tune is played <strong>${refLoud ? "loud (forte)" : "quiet (piano)"}</strong>. Then it is played again. Is the <strong>second</strong> playing loud or quiet?`,
      audio: S.playableSequence([
        { stimulus: a, perf: Object.assign({ dynamics: { level: refLoud ? "f" : "p" } }, shared) },
        { stimulus: b, perf: Object.assign({ dynamics: { level: loud ? "f" : "p" } }, shared) },
      ]),
      choices: choices(rng, ans, [LOUD, QUIET], 2),
      answer: ans,
      explanation: `The second playing was <b>${loud ? "forte" : "piano"}</b>, ${loud ? "loud" : "quiet"}${loud === refLoud ? ", the same as the first" : ", the opposite of the first"}. Nothing else changed: same notes, same speed, same touch. Loudness on its own is the feature called <em>dynamics</em>.`,
      meta: { ...meta(stage, a), practised: { dynamics: loud ? "f" : "p" } },
    };
  }
  const loud = rng.bool();
  let stim, level;
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, answerOf);
    stim = S.excerptStimulus(ex);
    level = ex.facts.dynamics.level;
  } else {
    stim = S.phrase(rng, {});
    level = stage === "introduce" ? (loud ? "ff" : "pp") : (loud ? "f" : "p");
  }
  const isLoud = isLoudLevel(level);
  const ans = isLoud ? LOUD : QUIET;
  return {
    prompt: `Listen: is this music <strong>loud</strong> or <strong>quiet</strong>?`,
    audio: S.playable(stim, { dynamics: { level }, tempo: tempoOf(rng, stim), articulation: freeArticulation(rng) }),
    choices: choices(rng, ans, [LOUD, QUIET], 2),
    answer: ans,
    explanation: levelExplanation(isLoud)
      + (stage === "transfer" ? ` The composer marked this passage <em>${level}</em>.` : "") + creditLine(stim),
    meta: { ...meta(stage, stim), practised: { dynamics: isLoud ? "f" : "p" } },
  };
}

function changeQuestion(rng, grade) {
  const excerpts = S.excerpts.lasting("dynamics", (ex) => ex.facts.dynamics.change === "cresc" || ex.facts.dynamics.change === "dim");
  const allowed = S.withTransfer(["generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts);
  const answerOf = (e) => e.facts.dynamics.change;
  const stage = S.chooseStage(rng, grade, allowed, S.realShare(excerpts, [answerOf]));
  let stim, d, tempo;
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, answerOf);
    stim = S.excerptStimulus(ex);
    d = S.excerptDynamics(ex.facts.dynamics);
    tempo = S.excerptTempo(ex);
  } else {
    stim = S.phrase(rng, {});
    const up = rng.bool();
    const [quiet, loud] = stage === "introduce" ? ["pp", "ff"] : ["p", "f"];
    d = { level: up ? quiet : loud, change: up ? "cresc" : "dim", to: up ? loud : quiet, from: stage === "introduce" ? 0 : rng.pick([0, 0.25]) };
    tempo = freeTempo(rng);
  }
  const grow = d.change === "cresc";
  const ans = grow ? CRESC : DIM;
  return {
    prompt: `Listen: does this music get <strong>louder</strong> or <strong>quieter</strong>?`,
    audio: S.playable(stim, { dynamics: d, tempo, articulation: freeArticulation(rng) }),
    choices: choices(rng, ans, [CRESC, DIM], 2),
    answer: ans,
    explanation: changeExplanation(grow) + creditLine(stim),
    meta: { ...meta(stage, stim), practised: { dynamics: grow ? "cresc" : "dim" } },
  };
}

// A change of loudness, sudden or gradual and either way: from the transfer
// stage a real excerpt whose marks change its level.
function mannerQuestion(rng, grade) {
  const excerpts = S.excerpts.lasting("dynamics", (ex) => ["cresc", "dim", "sudden"].includes(ex.facts.dynamics.change));
  const answerOf = (e) => mannerValue(e.facts.dynamics);
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts), S.realShare(excerpts, [answerOf]));
  let stim, d, tempo;
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, answerOf);
    stim = S.excerptStimulus(ex);
    d = S.excerptDynamics(ex.facts.dynamics);
    tempo = S.excerptTempo(ex);
  } else {
    stim = S.phrase(rng, {});
    const up = rng.bool();
    const [quiet, loud] = stage === "introduce" ? ["pp", "ff"] : ["p", "f"];
    d = dynamicChange(rng, up ? quiet : loud, up ? loud : quiet, up, rng.bool());
    if (stage === "introduce") d.from = 0;
    tempo = freeTempo(rng);
  }
  const ans = mannerValue(d);
  return {
    prompt: `Listen: the loudness of this music changes. Is the change <strong>sudden</strong> or <strong>gradual</strong>?`,
    audio: S.playable(stim, { dynamics: d, tempo, articulation: freeArticulation(rng) }),
    choices: choices(rng, ans, [SUDDEN, GRADUAL], 2),
    answer: ans,
    explanation: mannerExplanation(d) + creditLine(stim),
    meta: { ...meta(stage, stim), practised: { dynamics: d.change } },
  };
}

const DYNAMICS_QUESTION = { level: levelQuestion, direction: changeQuestion, manner: mannerQuestion };

function dynamicsQuestion(grade) {
  return function (rng) {
    return DYNAMICS_QUESTION[pick(rng, DYNAMICS_ASKS[grade])](rng, grade);
  };
}

// --- Articulation ------------------------------------------------------------

const LEGATO = "Smooth (legato)";
const STACCATO = "Detached (staccato)";

function articulationExplanation(legato) {
  return legato
    ? `That was <b>legato</b>: each note flows into the next with no gap. A slur (a curved line over the notes) asks for this.`
    : `That was <b>staccato</b>: each note is short, with a little silence after it. Dots above or below the noteheads ask for this.`;
}

function articulationQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.lasting("articulation", EXCERPT_HAS.articulation);
    const allowed = S.withTransfer(["discriminate", "generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts);
    const answerOf = (e) => e.facts.articulation;
    const stage = S.chooseStage(rng, grade, allowed, S.realShare(excerpts, [answerOf]));
    const level = freeLevel(rng);
    if (stage === "discriminate") {
      const [a, b] = S.twins(rng, {}, {}, {});
      const refLegato = rng.bool();
      const legato = rng.bool();
      const tempo = freeTempo(rng);
      const ans = legato ? LEGATO : STACCATO;
      return {
        prompt: `Listen: first the tune is played <strong>${refLegato ? "smoothly (legato)" : "detached (staccato)"}</strong>. Then it is played again. Is the <strong>second</strong> playing smooth or detached?`,
        audio: S.playableSequence([
          { stimulus: a, perf: { articulation: refLegato ? "legato" : "staccato", tempo, dynamics: { level } } },
          { stimulus: b, perf: { articulation: legato ? "legato" : "staccato", tempo, dynamics: { level } } },
        ]),
        choices: choices(rng, ans, [LEGATO, STACCATO], 2),
        answer: ans,
        explanation: `The second playing was <b>${legato ? "legato" : "staccato"}</b>${legato === refLegato ? ", the same as the first" : ", the opposite of the first"}: ${legato ? "each note joined to the next" : "each note clipped short, with silence after it"}. Same notes, same speed: only the <em>articulation</em> can differ.`,
        meta: { ...meta(stage, a), practised: { articulation: legato ? "legato" : "staccato" } },
      };
    }
    let stim, articulation;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, answerOf);
      stim = S.excerptStimulus(ex);
      articulation = ex.facts.articulation;
    } else {
      stim = S.phrase(rng, {});
      articulation = rng.bool() ? "legato" : "staccato";
    }
    const legato = articulation === "legato";
    const ans = legato ? LEGATO : STACCATO;
    return {
      prompt: `Listen: are these notes played <strong>smoothly</strong> or <strong>detached</strong>?`,
      audio: S.playable(stim, { articulation, tempo: tempoOf(rng, stim), dynamics: { level } }),
      choices: choices(rng, ans, [LEGATO, STACCATO], 2),
      answer: ans,
      explanation: articulationExplanation(legato)
        + (stage === "transfer" ? ` The composer's markings in this passage ask for ${legato ? "slurred, legato" : "staccato"} playing.` : "") + creditLine(stim),
      meta: { ...meta(stage, stim), practised: { articulation } },
    };
  };
}

// --- Tempo -------------------------------------------------------------------

const TEMPO_LABEL = { accel: "Getting faster", rit: "Getting slower", steady: "Staying the same" };
const TEMPO_EXPLANATION = {
  accel: `That was an <b>accelerando</b> (<em>accel.</em>): partway through, the beat began to come gradually sooner.`,
  rit: `That was a <b>ritardando</b> (<em>rit.</em>): partway through, the beat began to stretch out, gradually slowing.`,
  steady: `The tempo stayed <b>steady</b>: the beat kept the same speed from start to finish, even where the notes were shorter or longer.`,
};

const tempoMarked = (marking) => (marking ? ` The score marks it ${ended(`<em>${marking}</em>`)}` : "");

// What an excerpt's tempo does: the change marked in its score, or steady where
// the score has no words at all that could ask for one. Null where it has some
// that leave the tempo in doubt.
const STEADY = Object.freeze({ change: "steady", from: 0, marking: null });
const excerptTempoChange = (ex) => ex.facts.tempoChange || (ex.marks.texts.length ? null : STEADY);

function tempoQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.lasting("metre", excerptTempoChange);
    const allowed = S.withTransfer(["generalise"], excerpts);
    const answerOf = (e) => excerptTempoChange(e).change;
    const stage = S.chooseStage(rng, grade, allowed, S.realShare(excerpts, [answerOf]));
    let stim, change, from, bpm, marking;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, answerOf);
      stim = S.excerptStimulus(ex);
      ({ change, from, marking } = excerptTempoChange(ex));
      bpm = S.excerptTempo(ex, true).bpm;
    } else {
      stim = S.phrase(rng, { bars: 8 });
      change = pick(rng, ["accel", "rit", "steady"]);
      from = 0.4;
      bpm = rng.int(84, 108);
    }
    const ans = TEMPO_LABEL[change];
    return {
      prompt: `Listen: is the <strong>tempo</strong> (speed) getting faster, getting slower, or staying the same?`,
      audio: S.playable(stim, { tempo: { bpm, change, from, amount: 0.4 }, articulation: freeArticulation(rng), dynamics: { level: freeLevel(rng) } }),
      choices: choices(rng, ans, Object.values(TEMPO_LABEL), 3),
      answer: ans,
      explanation: TEMPO_EXPLANATION[change] + tempoMarked(marking) + creditLine(stim),
      meta: { ...meta(stage, stim), practised: { tempoChange: change } },
    };
  };
}

// --- Tonality ----------------------------------------------------------------

// Spelled name of a key's tonic and of the 3rd above it.
function tonicAndThird(key, mode) {
  const sc = M.scale(key, mode === "minor" ? "naturalMinor" : "major");
  return { tonic: M.spelledName(sc[0]), third: M.spelledName(sc[2]) };
}

function tonalityEvidence(facts) {
  const { tonic, third } = tonicAndThird(facts.key, facts.mode);
  const home = facts.cadence === "perfect"
    ? `The home note is <b>${tonic}</b>: a perfect cadence, the dominant chord then the tonic, confirms it.`
    : `The music comes to rest on <b>${tonic}</b>, its home note.`;
  return `${home} The 3rd above ${tonic} is <b>${third}</b>, ${facts.mode === "minor" ? "a <b>minor</b> 3rd (three semitones)" : "a <b>major</b> 3rd (four semitones)"}, and that 3rd is what makes the key ${facts.mode}.`;
}

// Whether a score sounds the 3rd of its key, without which a line on its own
// is neither major nor minor.
function soundsThird(score) {
  const third = M.pitchClass(tonicAndThird(score.key, score.mode).third);
  return score.events.some((e) => e.notes.some((n) => n % 12 === third));
}

// The key of an excerpt with a tonality fact, which a perfect cadence confirms.
const excerptKey = (ex) => ({ key: ex.facts.key.key, mode: ex.facts.key.mode, cadence: "perfect" });

function tonalityQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.lasting("tonality");
    const allowed = S.withTransfer(["discriminate", "generalise"].concat(grade <= 3 ? ["introduce"] : []), excerpts);
    const answerOf = (e) => e.facts.tonality;
    const stage = S.chooseStage(rng, grade, allowed, S.realShare(excerpts, [answerOf]));
    const perf = { tempo: freeTempo(rng), articulation: freeArticulation(rng), dynamics: { level: freeLevel(rng) } };
    if (stage === "discriminate") {
      const key = pick(rng, S.PARALLEL_TONICS);
      const refMinor = rng.bool();
      const minor = rng.bool();
      const base = { key, bars: 4, cadence: "perfect", metre: pick(rng, ["2/4", "3/4", "4/4"]) };
      const [a, b] = S.twins(rng, base, { mode: refMinor ? "minor" : "major" }, { mode: minor ? "minor" : "major" });
      const ans = minor ? "Minor" : "Major";
      const { third: majorThird } = tonicAndThird(key, "major");
      const { third: minorThird } = tonicAndThird(key, "minor");
      return {
        prompt: `Listen: first a tune in <strong>${key} ${refMinor ? "minor" : "major"}</strong>. Then the same tune again, still centred on ${key}. Is the <strong>second</strong> version major or minor?`,
        audio: S.playableSequence([{ stimulus: a, perf }, { stimulus: b, perf }]),
        choices: choices(rng, ans, ["Major", "Minor"], 2),
        answer: ans,
        explanation: `The second version was in ${key} ${ans.toLowerCase()}${minor === refMinor ? ", like the first" : ", unlike the first"}. Both centre on ${key}; what changes is the 3rd above it: ${majorThird} in major, a semitone lower (${minorThird}) in minor. That 3rd colours every chord built on the home note.`,
        meta: { ...meta(stage, a), practised: { tonality: minor ? "minor" : "major" } },
      };
    }
    let stim;
    if (stage === "transfer") {
      stim = S.excerptStimulus(S.pickByAnswer(rng, excerpts, answerOf));
    } else {
      const mode = rng.bool() ? "major" : "minor";
      stim = S.phrase(rng, { key: pick(rng, S.PARALLEL_TONICS), mode, bars: stage === "introduce" ? 4 : 8, cadence: "perfect" });
    }
    const facts = stage === "transfer" ? excerptKey(stim.source.excerpt) : stim.facts;
    const ans = facts.mode === "minor" ? "Minor" : "Major";
    return {
      prompt: `Listen to this passage. Is it in a <strong>major</strong> or a <strong>minor</strong> key?`,
      audio: S.playable(stim, stage === "transfer" ? Object.assign({}, perf, { tempo: S.excerptTempo(stim.source.excerpt) }) : perf),
      choices: choices(rng, ans, ["Major", "Minor"], 2),
      answer: ans,
      explanation: `That was <b>${ans.toLowerCase()}</b>. ${tonalityEvidence(facts)}${creditLine(stim)}`,
      meta: { ...meta(stage, stim), practised: { tonality: facts.mode } },
    };
  };
}

// --- Character ---------------------------------------------------------------

// Each character is a point in {tempo, articulation, mode, register, metre,
// accompaniment} space, chosen so the four are distinguishable by ear.
// `simple` is what differs where a piece has to be in simple time, and `bars` the
// lengths a composed one may have, so that how long it lasts says little about it.
const CHARACTERS = [
  { name: "march-like", tempo: "moderate", articulation: "detached", mode: "major", transpose: 0, metre: "2/4", bars: [6, 8], accompaniment: "march", level: "f",
    why: "a steady, moderate two-in-a-bar tread with firm, detached notes over an oom-pah bass, in a major key" },
  { name: "playful", tempo: "fast", articulation: "staccato", mode: "major", transpose: 12, metre: "6/8", bars: [8], accompaniment: "compound", level: "mp",
    why: "a quick, skipping 6/8 lilt with light staccato notes in a high, bright register",
    simple: { metre: "2/4", accompaniment: "block", why: "a quick, light two-in-a-bar with staccato notes in a high, bright register" } },
  { name: "songful", tempo: "moderate", articulation: "legato", mode: "major", transpose: 0, metre: "3/4", bars: [4, 6, 8], accompaniment: "block", level: "mp",
    why: "a flowing tune with every note joined to the next over sustained chords, like a song" },
  { name: "solemn", tempo: "slow", articulation: "legato", mode: "minor", transpose: -12, metre: "4/4", bars: [4], accompaniment: "block", level: "p",
    why: "a slow, low, minor-key tune over held chords: grave and weighty" },
];

function characterExplanation(ch) {
  return `That was <b>${ch.name}</b>: ${ch.why}. Character comes from several features together (tempo, articulation, register, key, metre and accompaniment), so describe the whole effect, not one feature.`;
}

function markedCharacterExplanation(ch, marked) {
  return `<b>${ch.name}</b>. The score is marked <em>${marked.marking}</em>: <em>${marked.keyword}</em> means ${marked.meaning}. Listen for how tempo, articulation and accompaniment carry that character.`;
}

// TEMPO_BPM counts beats, which are dotted crotchets in 6/8.
const characterTempo = (rng, ch) => ({ bpm: Math.round(TEMPO_BPM[ch.tempo] * (ch.metre === "6/8" ? 1.5 : 1) * rng.int(88, 112) / 100) });

function characterQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.lasting("character", EXCERPT_HAS.character);
    const allowed = S.withTransfer(["generalise"], excerpts);
    const answerOf = (e) => e.facts.character.word;
    const stage = S.chooseStage(rng, grade, allowed, S.realShare(excerpts, [answerOf]));
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, answerOf);
      const stim = S.excerptStimulus(ex);
      const ch = CHARACTERS.find((c) => c.name === ex.facts.character.word);
      return {
        prompt: `Listen to this passage. Which word best describes its <strong>character</strong>?`,
        audio: S.playable(stim, { tempo: S.excerptTempo(ex), articulation: ex.facts.articulation || ch.articulation, dynamics: { level: (ex.facts.dynamics && ex.facts.dynamics.level) || ch.level } }),
        choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4),
        answer: ch.name,
        explanation: markedCharacterExplanation(ch, ex.facts.character) + creditLine(stim),
        meta: meta(stage, stim),
      };
    }
    const ch = pick(rng, CHARACTERS);
    const stim = S.phrase(rng, { mode: ch.mode, metre: ch.metre, accompaniment: ch.accompaniment, bars: pick(rng, ch.bars), keys: S.MAJOR_KEYS, minorKeys: S.MINOR_KEYS });
    return {
      prompt: `Listen to this passage. Which word best describes its <strong>character</strong>?`,
      audio: S.playable(stim, { tempo: characterTempo(rng, ch), articulation: ch.articulation, transpose: ch.transpose, dynamics: { level: ch.level } }),
      choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4),
      answer: ch.name,
      explanation: characterExplanation(ch),
      meta: meta(stage, stim),
    };
  };
}

// --- Style and period --------------------------------------------------------

// A turn on each of three to five neighbouring notes, falling by step to the key
// note: the note, the one above, the note, the one below, the note.
function turnSequence(rng) {
  const tonic = 60 + M.pitchClass(pick(rng, S.MAJOR_KEYS));
  const mains = Array.from({ length: rng.int(3, 5) }, (_, i) => i).reverse();
  const degrees = [...mains.flatMap((main) => [main, main + 1, main, main - 1, main]), 0];
  const durations = [...mains.flatMap(() => [1, 0.25, 0.25, 0.25, 0.25]), 2];
  const events = lineEvents(degrees.map((degree) => tonic + melodyEngine.degreeSemitone(degree, "major")), durations, { voice: "melody" });
  return { score: { beatsPerBar: 2, beatUnit: 1, events }, perf: { tempo: { bpm: rng.int(72, 84) }, articulation: "detached", dynamics: { level: "mf" } } };
}

function albertiPhrase(rng) {
  const { score } = S.phrase(rng, { mode: "major", metre: "4/4", accompaniment: "alberti", range: [69, 84] });
  return { score, perf: { tempo: { bpm: rng.int(100, 120) }, articulation: "legato", dynamics: { level: "mf" } } };
}

// The places in a tune where it moves by a tone from a note long enough to share
// its time with the semitone between.
const tonesToFill = (tune) => tune.filter((e, i) => e.beats >= 1 && tune[i + 1] && Math.abs(tune[i + 1].notes[0] - e.notes[0]) === 2);

function chromaticRubato(rng) {
  const { score } = drawUntil(() => S.phrase(rng, { mode: "major", metre: pick(rng, ["3/4", "4/4"]), accompaniment: "waltz" }),
    (p) => tonesToFill(S.melodyOf(p.score)).length > 0);
  const tune = S.melodyOf(score);
  const from = pick(rng, tonesToFill(tune));
  const to = tune[tune.indexOf(from) + 1];
  const half = from.beats / 2;
  const events = score.events.flatMap((e) => (e !== from ? [e] : [Object.assign({}, e, { beats: half }),
    { at: e.at + half, beats: half, notes: [(e.notes[0] + to.notes[0]) / 2], voice: "melody" }]));
  return { score: Object.assign({}, score, { events }),
    perf: { tempo: { bpm: rng.int(80, 96), change: "rubato", amount: 0.4 }, articulation: "legato", dynamics: { level: "p", change: "swell", to: "ff" } } };
}

// `count` note lengths, no two in a row the same.
function unevenDurations(rng, count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(pick(rng, [0.25, 0.5, 0.75, 1.25].filter((b) => b !== out[i - 1])));
  return out;
}

// The fewest beats in which a scale can be taken in.
const WHOLE_TONE_BEATS = 7;

// Up a whole-tone scale and part of the way down, no two notes in a row the same
// length, with accents on two to four of them.
function wholeToneScale(rng) {
  const start = rng.int(57, 64);
  const top = rng.int(5, 7);
  const steps = [...Array(top + 1).keys(), ...Array.from({ length: rng.int(3, top) }, (_, i) => top - 1 - i)];
  const durations = drawUntil(() => unevenDurations(rng, steps.length), (all) => all.reduce((a, b) => a + b) >= WHOLE_TONE_BEATS);
  const accented = rng.shuffle([...steps.keys()]).slice(0, rng.int(2, 4));
  const events = lineEvents(steps.map((step) => start + 2 * step), durations, { voice: "melody" })
    .map((e, i) => Object.assign(e, { accent: accented.includes(i) ? 1.6 : 0.8 }));
  return { score: { beatsPerBar: 4, beatUnit: 1, events }, perf: { tempo: { bpm: rng.int(76, 92) }, articulation: "legato", dynamics: { level: "mf" } } };
}

// Each option is a textbook device, composed afresh every time as
// { score, perf }; the answer describes the device and the explanation names the
// era it is associated with.
const DEVICES = [
  {
    desc: "A melody decorated with a <b>turn</b> ornament, each little figure a step lower than the last (a descending <b>sequence</b>), at a strict, even tempo",
    compose: turnSequence,
    era: "the ornamented, sequential writing common in Baroque music",
  },
  {
    desc: "A tune over a broken-chord <b>Alberti bass</b> (a low-high-middle-high accompaniment figure) moving through a clear cadence",
    compose: albertiPhrase,
    era: "the Alberti-bass accompaniment common in Classical-era music",
  },
  {
    desc: "A flowing melody with a <b>chromatic</b> passing note, stretching and relaxing the tempo (<b>rubato</b>) under a broad dynamic swell",
    compose: chromaticRubato,
    era: "the chromatic, rubato-driven melody common in Romantic music",
  },
  {
    desc: "A scale of equal <b>whole-tone</b> steps (no semitones at all), played with deliberately irregular note-lengths and accents",
    compose: wholeToneScale,
    era: "the whole-tone colour explored by early-twentieth-century composers",
  },
];


function periodExplanation(period) {
  return `<b>${period.name}</b>. Music of this period typically has ${period.evidence}.`;
}

function styleQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.lasting("period", EXCERPT_HAS.style);
    const stage = excerpts.length && rng.bool(0.7) ? "transfer" : "introduce";
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.period.name);
      const stim = S.excerptStimulus(ex);
      const period = ex.facts.period;
      return {
        prompt: `Listen to this passage. Which <strong>period</strong> does it come from?`,
        audio: S.playable(stim, { tempo: S.excerptTempo(ex), articulation: ex.facts.articulation || "legato", dynamics: { level: (ex.facts.dynamics && ex.facts.dynamics.level) || "mf" } }),
        choices: rng.shuffle(PERIODS.slice()),
        answer: period.name,
        explanation: periodExplanation(period) + creditLine(stim),
        meta: { ...meta(stage, stim), practised: { period: period.name } },
      };
    }
    const d = pick(rng, DEVICES);
    const { score, perf } = d.compose(rng);
    return {
      prompt: `Listen to this short passage. Which <strong>description</strong> best matches what you hear?`,
      audio: S.playable({ score }, perf),
      choices: choices(rng, d.desc, DEVICES.map((x) => x.desc), 4),
      answer: d.desc,
      explanation: `You heard ${d.desc.charAt(0).toLowerCase() + d.desc.slice(1)}. That kind of writing is associated with ${d.era}. A single device is a clue, not proof: real pieces combine several, which is why other questions here use real music.`,
      meta: meta("introduce", null, "scaffolded"),
    };
  };
}

// --- Texture -----------------------------------------------------------------

const TEXTURES = {
  single: "A single melodic line",
  accompanied: "A melody with chordal accompaniment",
  twoLines: "Two independent moving lines",
};
const TEXTURE_EXPLANATION = {
  single: `That was <b>a single melodic line</b>: one note at a time, with nothing underneath (a <em>monophonic</em> texture).`,
  accompanied: `That was <b>a melody with chordal accompaniment</b>: one line leads while the others fill in chords beneath it (a <em>homophonic</em> texture).`,
  twoLines: `That was <b>two independent lines</b>: each has its own shape, often moving in opposite directions, and neither is just accompanying the other (a <em>contrapuntal</em> texture).`,
};

// A phrase's tune with no accompaniment, its mode clear from the tune alone.
function singleLine(rng, spec) {
  return drawUntil(() => S.phrase(rng, Object.assign({}, spec, { accompaniment: "none" })), (p) => soundsThird(p.score));
}

// A generated melody over an independent companion line, as score events. The
// lines close on the home note, in unison or an octave apart, and the melody
// sounds the 3rd, so the key is clear without chords. It is in `key` and `mode`
// where they are given, and always four bars of 2/4.
function twoLineScore(rng, { key = null, mode = null } = {}) {
  const spec = Object.assign({}, MULTI_PART_SPEC, key && { keys: [key], minorKeys: [key] }, mode && { mode });
  const { melody: m, lines: [, companion] } = melodyEngine.generateParts(rng, spec, 2);
  const events = [...lineEvents(m.notes, m.durations, { voice: "melody" }), ...lineEvents(companion, m.durations, { voice: "inner" })];
  return { metre: "2/4", beatsPerBar: m.beatsPerBar, beatUnit: 1, bars: m.bars, events, key: m.key, mode: m.mode };
}

const lineOf = (score, voice) => score.events.filter((e) => e.voice === voice).map((e) => e.notes[0]);

// Whether each line of `a` runs on into `b` as one line would: within an octave
// over both, with no wide or awkward leap where they meet, and the two lines not
// moving there in parallel 5ths or octaves.
function runsOn(a, b) {
  const lines = ["melody", "inner"].map((voice) => ({ from: lineOf(a, voice), to: lineOf(b, voice) }));
  const meeting = lines.map(({ from, to }) => [from.at(-1), to[0]]);
  return !melodyEngine.parallelPerfects(meeting[1], meeting[0]) && lines.every(({ from, to }, i) => {
    const line = [...from, ...to];
    return Math.max(...line) - Math.min(...line) <= 12 && Math.abs(meeting[i][1] - meeting[i][0]) <= 7
      && !melodyEngine.melodicFaults(line, M.pitchClass(a.key), a.mode).length;
  });
}

// Two independent lines for four or eight bars: one phrase, or two in one key.
function twoLines(rng, bars, given) {
  const [first, second] = bars === 4 ? [twoLineScore(rng, given)] : drawUntil(() => {
    const opening = twoLineScore(rng, given);
    return [opening, twoLineScore(rng, opening)];
  }, ([a, b]) => runsOn(a, b));
  const { key, mode, metre } = first;
  const score = second ? Object.assign(S.joinScores([first, second]), { key, mode, metre }) : first;
  return Object.assign(S.generated(score), { facts: { key, mode, metre } });
}

function textureQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.lasting("texture", EXCERPT_HAS.texture);
    const allowed = S.withTransfer(["generalise"], excerpts);
    const answerOf = (e) => e.facts.texture;
    const stage = S.chooseStage(rng, grade, allowed, S.realShare(excerpts, [answerOf]));
    let stim, type;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, answerOf);
      stim = S.excerptStimulus(ex);
      type = ex.facts.texture;
    } else {
      type = pick(rng, Object.keys(TEXTURES));
      if (type === "twoLines") stim = twoLines(rng, pick(rng, [4, 8]));
      else {
        const spec = { accompaniment: pick(rng, ["block", "waltz", "alberti"]), metre: pick(rng, ["2/4", "3/4", "4/4"]) };
        stim = type === "single" ? singleLine(rng, spec) : S.phrase(rng, spec);
      }
    }
    const ans = TEXTURES[type];
    return {
      prompt: `Listen to the <strong>texture</strong>: is it a single line, a melody with accompaniment, or two independent moving lines?`,
      audio: S.playable(stim, { tempo: tempoOf(rng, stim), articulation: "legato", dynamics: { level: "mf" } }),
      choices: choices(rng, ans, Object.values(TEXTURES), 3),
      answer: ans,
      explanation: TEXTURE_EXPLANATION[type] + creditLine(stim),
      meta: { ...meta(stage, stim), practised: { texture: type } },
    };
  };
}

// --- Structure ---------------------------------------------------------------

const FORMS = [
  { name: "AB (binary)", seq: ["A", "B"], gloss: "two different sections one after the other, with no return: <b>binary</b> form", returned: false },
  { name: "ABA (ternary)", seq: ["A", "B", "A"], gloss: "an opening section, a contrasting middle, then the opening again: <b>ternary</b> form", returned: true },
  { name: "AABA (song form)", seq: ["A", "A", "B", "A"], gloss: "the opening stated twice, a contrasting middle, then the opening once more: the 32-bar <b>song form</b> in miniature", returned: true },
];

// The dominant of a major key, or the relative major of a minor key: where a
// contrasting middle section usually goes.
function contrastKey(key, mode) {
  if (mode === "minor") return { key: M.relativeMajorOf(key), mode: "major" };
  return { key: M.spelledName(M.transpose(M.parseSpelled(key, 4), 5, "perfect"), { unicode: false }), mode: "major" };
}

const STRUCTURE_PROMPT = `Listen to this passage, made of short sections. What is its <strong>structure</strong>?`;

// The form named by an excerpt's structure fact ("ABA" and so on).
const formNamed = (seq) => FORMS.find((f) => f.seq.join("") === seq);

// Chords, bar by bar, for a second section that ends the piece: it sets out
// from the relative key's side and closes with a perfect cadence at home, as
// the second half of a binary form does.
const CLOSING_PLANS = {
  major: [[6, 2, 5, 1], [6, 4, 5, 1]],
  minor: [[3, 6, 5, 1], [3, 4, 5, 1]],
};
// The half that comes before it in a section of eight bars, resting on V.
const OPENING_PLANS = { major: [6, 2, 4, 5], minor: [3, 6, 4, 5] };

// How much of tune `b` before its closing bar has the notes of `a` at the same
// moments.
function overlap(a, b) {
  const heard = new Set(S.melodyOf(a).map((e) => `${e.at}:${e.notes[0]}`));
  const tune = S.melodyOf(b).slice(0, -1);
  return tune.filter((e) => heard.has(`${e.at}:${e.notes[0]}`)).length / tune.length;
}

// Sections laid end to end into one score, which ends in its home key. A
// middle section moves to a contrasting key, as the opening returns after it.
// `texture` is one of TEXTURES, two lines being always in 2/4. The two sections of
// an AB piece may be twice as long, so that a longer piece need not have more of them.
function formStimulus(rng, form, metre, mode, texture) {
  if (texture === "twoLines") return twoLineForm(rng, form, mode);
  const single = texture === "single";
  const bars = form.returned ? 4 : pick(rng, [4, 8]);
  const a = (single ? singleLine : S.phrase)(rng, { metre, mode, bars, cadence: "perfect" }).score;
  const section = form.returned
    ? Object.assign(contrastKey(a.key, a.mode), { cadence: "imperfect" })
    : { key: a.key, mode: a.mode, cadence: "perfect",
      plan: (bars === 8 ? OPENING_PLANS[a.mode] : []).concat(pick(rng, CLOSING_PLANS[a.mode].filter((plan) => plan[1] !== a.chords[1].degree))) };
  const accompaniment = single ? "none" : a.metre === "3/4" ? "block" : "alberti";
  const b = drawUntil(() => S.phrase(rng, Object.assign({ metre, bars: 4, accompaniment }, section)).score, (s) => overlap(a, s) < 1 / 3);
  return joinSections(form, a, b);
}

function twoLineForm(rng, form, mode) {
  const a = twoLineScore(rng, { mode });
  const b = drawUntil(() => twoLineScore(rng, form.returned ? contrastKey(a.key, a.mode) : a), (s) => overlap(a, s) < 1 / 3);
  return joinSections(form, a, b);
}

function joinSections(form, a, b) {
  const { key, mode, metre } = a;
  const score = Object.assign(S.joinScores(form.seq.map((s) => (s === "A" ? a : b))), { key, mode, metre });
  return Object.assign(S.generated(score), { facts: { key, mode, metre } });
}

// `sectionBars`, for real music, is how many bars each section lasted.
function formExplanation(form, sectionBars) {
  const length = sectionBars ? ` Each section lasted ${sectionBars} bars.` : "";
  return `That was <b>${form.name}</b>: ${form.gloss}.${length} Label each section as you hear it and ask whether the opening comes back: here it ${form.returned ? "did" : "did not"}.`;
}

function structureQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.lasting("structure", EXCERPT_HAS.structure);
    const answerOf = (e) => e.facts.structure.form;
    const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts), S.realShare(excerpts, [answerOf]));
    let stim, form, perf, sectionBars;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, answerOf);
      stim = S.excerptStimulus(ex);
      form = formNamed(ex.facts.structure.form);
      sectionBars = ex.facts.structure.bars;
      perf = { tempo: S.excerptTempo(ex), articulation: ex.facts.articulation || "legato", dynamics: S.excerptDynamics(ex.facts.dynamics) };
    } else {
      form = pick(rng, FORMS);
      stim = formStimulus(rng, form, pick(rng, ["2/4", "3/4", "4/4"]), "major", "accompanied");
      perf = { tempo: freeTempo(rng), articulation: "legato", dynamics: { level: "mf" } };
    }
    return {
      prompt: STRUCTURE_PROMPT,
      audio: S.playable(stim, perf),
      choices: choices(rng, form.name, FORMS.map((f) => f.name), 3),
      answer: form.name,
      explanation: formExplanation(form, sectionBars) + creditLine(stim),
      meta: meta(stage, stim),
    };
  };
}

// --- Several questions about one piece ---------------------------------------
//
// In a practical exam the feature questions, and the rhythm the candidate
// claps afterwards, all come from one piece. A piece is { stim, perf, facts }:
// the music, how it is played, and the answer to each feature it is asked
// about. FEATURE_FACTS says which fact each feature reads.

const FEATURES = ["dynamics", "articulation", "tempo", "tonality", "character", "style", "texture", "structure"];

// Pairs no generated piece can carry together: a character fixes the
// accompaniment and tune a form would replace, and only real music has a
// period. A piece asked about both must be an excerpt.
const CLASHES = [["character", "structure"], ["style", "structure"]];
// Pairs where one answer would give away the other in a generated piece, as a
// character fixes its articulation and texture. Asked together, they need an excerpt too.
const TELLING = [["character", "articulation"], ["character", "texture"]];
const hasPair = (pairs, features) => pairs.some((pair) => pair.every((f) => features.includes(f)));
const generatedClash = (features) => hasPair(CLASHES, features);

// The characters as a composed piece in one of `metres` has them.
const charactersIn = (metres) => CHARACTERS.map((c) => (metres.includes(c.metre) ? c : Object.assign({}, c, c.simple)));

// Whether an excerpt has the fact each feature needs, as the single-feature
// questions read it.
const EXCERPT_HAS = {
  dynamics: (ex, grade) => dynamicsKnown(ex.facts.dynamics, grade),
  articulation: (ex) => ex.facts.articulation === "legato" || ex.facts.articulation === "staccato",
  tempo: (ex) => !!excerptTempoChange(ex),
  tonality: (ex) => !!ex.facts.tonality,
  character: (ex) => !!ex.facts.character && CHARACTERS.some((c) => c.name === ex.facts.character.word),
  style: (ex) => !!ex.facts.period && PERIODS.includes(ex.facts.period.name),
  texture: (ex) => TEXTURES[ex.facts.texture] != null,
  structure: (ex) => !!ex.facts.structure && !!formNamed(ex.facts.structure.form),
};

// Every excerpt that can answer all of `features` at `grade`, in one of
// `metres`.
function excerptsFor(features, metres, grade) {
  return S.excerpts.lasting("metre", (ex) => metres.includes(ex.facts.metre)
    && features.every((f) => EXCERPT_HAS[f](ex, grade)));
}

function excerptPiece(rng, ex, features) {
  const f = ex.facts;
  const dyn = f.dynamics || null;
  const tempoChange = excerptTempoChange(ex);
  const character = f.character ? CHARACTERS.find((c) => c.name === f.character.word) : null;
  const key = f.tonality ? excerptKey(ex) : null;
  return {
    stim: S.excerptStimulus(ex),
    perf: S.excerptPerf(ex, { articulation: () => freeArticulation(rng), tempoAsked: features.includes("tempo") }),
    facts: {
      metre: f.metre,
      key: key && key.key,
      mode: key && key.mode,
      cadence: key && key.cadence,
      dynamics: dyn ? { level: dyn.level, change: dyn.change || null, to: dyn.to || null } : null,
      articulation: f.articulation || null,
      tempoChange: tempoChange && tempoChange.change,
      tempoMarking: tempoChange && tempoChange.marking,
      character,
      marked: character ? f.character : null,
      period: f.period || null,
      texture: f.texture || null,
      form: f.structure ? formNamed(f.structure.form) : null,
      sectionBars: f.structure ? f.structure.bars : null,
    },
  };
}

// A generated piece carrying an answer for each of `features` at `grade`, in
// one of `metres`. Every setting no feature asks about is drawn freely.
function generatedPiece(rng, grade, features, metres) {
  const has = (f) => features.includes(f);
  const ch = has("character") ? pick(rng, charactersIn(metres)) : null;
  const mode = ch ? ch.mode : pick(rng, ["major", "minor"]);
  const metre = ch ? ch.metre : pick(rng, metres);
  const form = has("structure") ? pick(rng, FORMS) : null;
  let texture = "accompanied";
  if (has("texture") && !ch) texture = pick(rng, Object.keys(TEXTURES).filter((t) => t !== "twoLines" || metres.includes("2/4")));

  let stim;
  if (form) stim = formStimulus(rng, form, metre, mode, texture);
  else if (texture === "twoLines") stim = twoLines(rng, has("tempo") ? 8 : pick(rng, [4, 8]), { mode });
  else {
    const spec = { mode, metre, bars: has("tempo") ? 8 : ch ? pick(rng, ch.bars) : 4, cadence: "perfect", accompaniment: ch ? ch.accompaniment : undefined };
    stim = texture === "single" ? singleLine(rng, spec) : S.phrase(rng, spec);
  }

  const tempo = ch ? characterTempo(rng, ch) : { bpm: freeTempo(rng).bpm };
  const tempoChange = has("tempo") ? pick(rng, ["accel", "rit", "steady"]) : null;
  if (tempoChange) Object.assign(tempo, { change: tempoChange, from: 0.4, amount: 0.4 });

  let articulation = ch ? ch.articulation : freeArticulation(rng);
  if (has("articulation") && !ch) articulation = pick(rng, ["legato", "staccato"]);

  let dynamics = { level: ch ? ch.level : freeLevel(rng) };
  let dynFact = null;
  if (has("dynamics")) {
    // Four of the six answers are changes once their direction is asked for.
    if (asksChange(grade) && rng.bool(asksDirection(grade) ? 2 / 3 : 1 / 2)) {
      const up = rng.bool();
      const level = ch ? ch.level : (up ? "p" : "f");
      dynamics = dynamicChange(rng, level, S.changeTarget(level, up), up, rng.bool());
      dynFact = { level, change: dynamics.change, to: dynamics.to };
    } else {
      const level = !ch ? pick(rng, ["p", "f"]) : isLoudLevel(ch.level) ? "f" : "p";
      dynamics = { level };
      dynFact = { level, change: null };
    }
  }

  return {
    stim,
    perf: { tempo, articulation, dynamics, transpose: ch ? ch.transpose : 0 },
    facts: {
      metre: stim.facts.metre, key: stim.facts.key, mode: stim.facts.mode,
      cadence: texture === "accompanied" ? "perfect" : null,
      dynamics: dynFact, articulation, tempoChange, character: ch, marked: null,
      period: null, texture, form,
    },
  };
}

// A piece that answers every one of `features`, in one of `metres`. A real
// excerpt is used when the grade's share of real music comes up and those that fit
// give every answer to each feature, as a learner who hears that the music is real
// could otherwise rule one out. Style and period are only ever asked of real music,
// and no generated piece is asked about a CLASHES or TELLING pair, so those need an excerpt, and the
// pair is null if the excerpts leave either feature a single answer. `accept`
// narrows the excerpts further (to those with a clap-back extract in the same
// piece, say).
function piece(rng, grade, features, metres, { accept = null } = {}) {
  const pool = excerptsFor(features, metres, grade).filter((ex) => !accept || accept(ex));
  const answerOf = (f) => (ex) => answerFact(ex, f, grade);
  const real = () => excerptPiece(rng, S.pickBalanced(rng, pool, features.map(answerOf)), features);
  if (features.includes("style") || generatedClash(features) || hasPair(TELLING, features)) {
    return features.every((f) => S.answersHeard(pool, answerOf(f)).length > 1) ? real() : null;
  }
  const covered = features.every((f) => S.coversAnswers(pool, answerOf(f), answersTo(f, grade)));
  const stage = S.chooseStage(rng, grade, covered ? S.withTransfer(["generalise"], pool) : ["generalise"],
    S.realShare(pool, features.map(answerOf)));
  return stage === "transfer" ? real() : generatedPiece(rng, grade, features, metres);
}

// The answer an excerpt gives for a feature at `grade`, as one of answersTo's, or
// null if it has none.
function answerFact(ex, feature, grade) {
  if (!EXCERPT_HAS[feature](ex, grade)) return null;
  const f = ex.facts;
  return {
    dynamics: () => askedDynamics(f.dynamics, grade),
    articulation: () => f.articulation,
    tempo: () => excerptTempoChange(ex).change,
    tonality: () => f.tonality,
    character: () => f.character.word,
    style: () => f.period.name,
    texture: () => f.texture,
    structure: () => f.structure.form,
  }[feature]();
}

// Every answer to a feature at `grade`, as answerFact gives them.
function answersTo(feature, grade) {
  return {
    dynamics: () => (!asksChange(grade) ? [LOUD, QUIET] : asksDirection(grade) ? VALUES.dynamics : [LOUD, QUIET, SUDDEN, GRADUAL]),
    articulation: () => ["legato", "staccato"],
    tempo: () => Object.keys(TEMPO_LABEL),
    tonality: () => ["major", "minor"],
    character: () => CHARACTERS.map((c) => c.name),
    style: () => PERIODS,
    texture: () => Object.keys(TEXTURES),
    structure: () => FORMS.map((form) => form.seq.join("")),
  }[feature]();
}

// A piece's dynamics as the questions at `grade` have them answered: a change by
// its manner alone until they ask for its direction too.
const askedDynamics = (d, grade) => (d.change && !asksDirection(grade) ? mannerValue(d) : dynamicsValue(d));

// Questions asked after the piece has been heard, one per feature. Each
// returns the prompt, choices, answer and explanation; the piece supplies
// the audio.
const ASK = {
  dynamics(rng, facts) {
    const d = facts.dynamics;
    if (d.change) {
      const ans = mannerValue(d);
      return { prompt: `Was the change in loudness <strong>sudden</strong> or <strong>gradual</strong>?`,
        choices: choices(rng, ans, [SUDDEN, GRADUAL], 2), answer: ans, explanation: mannerExplanation(d) };
    }
    const ans = dynamicsValue(d);
    return { prompt: `Was the music <strong>loud</strong> or <strong>quiet</strong>?`,
      choices: choices(rng, ans, [LOUD, QUIET], 2), answer: ans, explanation: levelExplanation(ans === LOUD) };
  },
  articulation(rng, facts) {
    const legato = facts.articulation === "legato";
    const ans = legato ? LEGATO : STACCATO;
    return { prompt: `Were the notes played <strong>smoothly</strong> or <strong>detached</strong>?`,
      choices: choices(rng, ans, [LEGATO, STACCATO], 2), answer: ans, explanation: articulationExplanation(legato) };
  },
  tempo(rng, facts) {
    const ans = TEMPO_LABEL[facts.tempoChange];
    return { prompt: `Did the <strong>tempo</strong> get faster, get slower, or stay the same?`,
      choices: choices(rng, ans, Object.values(TEMPO_LABEL), 3), answer: ans,
      explanation: TEMPO_EXPLANATION[facts.tempoChange] + tempoMarked(facts.tempoMarking) };
  },
  tonality(rng, facts) {
    const ans = facts.mode === "minor" ? "Minor" : "Major";
    return { prompt: `Was the music in a <strong>major</strong> or a <strong>minor</strong> key?`,
      choices: choices(rng, ans, ["Major", "Minor"], 2), answer: ans, explanation: `That was <b>${ans.toLowerCase()}</b>. ${tonalityEvidence(facts)}` };
  },
  character(rng, facts) {
    const ch = facts.character;
    return { prompt: `Which word best describes the music's <strong>character</strong>?`,
      choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4), answer: ch.name,
      explanation: facts.marked ? markedCharacterExplanation(ch, facts.marked) : characterExplanation(ch) };
  },
  style(rng, facts) {
    return { prompt: `Which <strong>period</strong> does the music come from?`,
      choices: rng.shuffle(PERIODS.slice()), answer: facts.period.name, explanation: periodExplanation(facts.period) };
  },
  texture(rng, facts) {
    const ans = TEXTURES[facts.texture];
    return { prompt: `What was the <strong>texture</strong>: a single line, a melody with accompaniment, or two independent moving lines?`,
      choices: choices(rng, ans, Object.values(TEXTURES), 3), answer: ans, explanation: TEXTURE_EXPLANATION[facts.texture] };
  },
  structure(rng, facts) {
    return { prompt: `The music was made of short sections. What was its <strong>structure</strong>?`,
      choices: choices(rng, facts.form.name, FORMS.map((f) => f.name), 3), answer: facts.form.name, explanation: formExplanation(facts.form, facts.sectionBars) };
  },
};

// A question about one feature of `p`, ending with the excerpt's credit.
function ask(rng, p, feature) {
  const q = ASK[feature](rng, p.facts);
  q.explanation += creditLine(p.stim);
  return Object.assign(q, { meta: pieceMeta(p) });
}

function pieceAudio(p) { return S.playable(p.stim, p.perf); }

// --- Describing the music in the learner's own words ------------------------
//
// A described question (see content/aural/describe.js) asks about several
// features of one piece at once, each a category answered by picking or
// typing. Every category offers all of its feature's answers, not just the
// two or three a single question would, so the choices give nothing away.

const FEATURE_LABEL = { dynamics: "Dynamics", articulation: "Articulation", tempo: "Tempo", tonality: "Tonality",
  character: "Character", style: "Style and period", texture: "Texture", structure: "Structure" };

const VALUES = {
  dynamics: [LOUD, QUIET, CRESC, DIM, SUDDEN_LOUDER, SUDDEN_QUIETER],
  articulation: [LEGATO, STACCATO],
  tempo: Object.values(TEMPO_LABEL),
  tonality: ["Major", "Minor"],
  character: CHARACTERS.map((c) => c.name),
  style: PERIODS,
  texture: Object.values(TEXTURES),
  structure: FORMS.map((f) => f.name),
};

// Whether a change of loudness `d` was sudden or gradual.
const mannerValue = (d) => (d.change === "sudden" ? SUDDEN : GRADUAL);

// A piece's dynamics as one of VALUES.dynamics.
function dynamicsValue(d) {
  if (d.change === "sudden") return isLoudLevel(d.to) ? SUDDEN_LOUDER : SUDDEN_QUIETER;
  if (d.change) return d.change === "cresc" ? CRESC : DIM;
  return isLoudLevel(d.level) ? LOUD : QUIET;
}

// The features whose answers real music covers least evenly, in the sets an open
// description balances: with all of them at once, the same few pieces would come up.
const BALANCED_TOGETHER = [["style", "dynamics", "articulation"], ["style", "articulation", "tempo"], ["dynamics", "texture", "tempo"]];

// Open descriptions by grade. At Grade 8 the candidate describes any notable
// features, the specification's examples being texture, structure,
// character, and style and period. Every piece answers at least `minFocus`
// of those `focus` features, and the learner comments on at least `require`
// features of their choice. A generated piece carries one of `generated`;
// no generated piece can carry style and period, nor character with
// structure (see CLASHES).
const OPEN_DESCRIBE = Object.freeze({
  8: {
    focus: ["texture", "structure", "character", "style"],
    minFocus: 2,
    require: 3,
    metres: ["2/4", "3/4", "4/4", "6/8"],
    generated: [
      ["structure", "texture", "tonality", "tempo", "dynamics", "articulation"],
      ["character", "texture", "tonality", "dynamics"],
    ],
  },
});

const pieceMeta = (p) => meta(p.stim.source.kind === "excerpt" ? "transfer" : "generalise", p.stim);

// Answers in a description's fuller vocabulary where a single question asks
// something narrower.
const DESCRIBE_ANSWER = { dynamics: (facts) => dynamicsValue(facts.dynamics) };

function describeCategory(rng, p, feature) {
  const a = ASK[feature](rng, p.facts);
  const answer = DESCRIBE_ANSWER[feature] ? DESCRIBE_ANSWER[feature](p.facts) : a.answer;
  return { id: feature, label: FEATURE_LABEL[feature], values: VALUES[feature], answer, explanation: a.explanation };
}

// A question describing `features` of `p`: every one of them, or with
// `open` ({ require, prompt }), the learner's own choice of at least
// `require`.
function described(rng, p, features, open) {
  const categories = features.map((f) => describeCategory(rng, p, f));
  const require = open ? Math.min(open.require, categories.length) : categories.length;
  const names = categories.map((c) => c.label.toLowerCase());
  return {
    prompt: open
      ? `${open.prompt} Comment on at least <strong>${require}</strong> features.`
      : `Listen to this piece, then describe its <strong>${names.join("</strong> and its <strong>")}</strong>.`,
    audio: pieceAudio(p),
    describe: { open: !!open, require, categories },
    answer: categories.map((c) => `${c.label}: ${c.answer}`).join("; "),
    explanation: `<ul class="describe-model">${categories.map((c) => `<li><b>${c.label}.</b> ${c.explanation}</li>`).join("")}</ul>${creditLine(p.stim)}`,
    meta: pieceMeta(p),
  };
}

// Questions on two or more named features of one piece, answered together.
function describeAsked(rng, p, features) {
  return described(rng, p, features, false);
}

// `features` with the focus features first.
const focusFirst = (features, focus) => features.filter((f) => focus.includes(f)).concat(features.filter((f) => !focus.includes(f)));

// An open description (Grade 8 Test D): describe the piece, choosing which
// features to talk about.
function describeFeaturesQuestion(grade) {
  const spec = OPEN_DESCRIBE[grade];
  const fits = (known) => known.length >= spec.require && known.filter((f) => spec.focus.includes(f)).length >= spec.minFocus;
  const focusNames = spec.focus.map((f) => FEATURE_LABEL[f].toLowerCase());
  const prompt = `Listen to this piece, then describe what stands out in your own words: its ${focusNames.slice(0, -1).join(", ")} or ${focusNames[focusNames.length - 1]}, and anything else you notice.`;
  return function (rng) {
    const inMetre = S.excerpts.lasting("metre", (ex) => spec.metres.includes(ex.facts.metre));
    const poolOf = (asked) => inMetre.filter((ex) => fits(asked.filter((f) => EXCERPT_HAS[f](ex, grade))));
    // Real music is described only by features it gives every answer to.
    const wide = poolOf(FEATURES);
    const covered = FEATURES.filter((f) => S.coversAnswers(wide.filter((ex) => EXCERPT_HAS[f](ex, grade)), (ex) => answerFact(ex, f, grade), answersTo(f, grade)));
    const pool = poolOf(covered);
    const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], pool));
    let p, features;
    if (stage === "transfer") {
      const ex = S.pickBalanced(rng, pool, pick(rng, BALANCED_TOGETHER).map((f) => (e) => answerFact(e, f, grade)));
      features = covered.filter((f) => EXCERPT_HAS[f](ex, grade));
      p = excerptPiece(rng, ex, features);
    } else {
      // Described only by the features it was drawn for: the rest are drawn from fewer answers.
      features = pick(rng, spec.generated);
      p = generatedPiece(rng, grade, features, spec.metres);
    }
    return described(rng, p, focusFirst(features, spec.focus), { require: spec.require, prompt });
  };
}

// Initial Test D: one feature question (loud/quiet or smooth/detached).
function g0FeatureQuestion(rng) {
  return rng.bool() ? dynamicsQuestion(0)(rng) : articulationQuestion(0)(rng);
}

const api = { dynamicsQuestion, articulationQuestion, tempoQuestion, tonalityQuestion, styleQuestion,
  textureQuestion, characterQuestion, structureQuestion, describeFeaturesQuestion, g0FeatureQuestion,
  FEATURES, FEATURE_LABEL, DEVICES, DESCRIBE_VALUES: VALUES, DYNAMICS_ASKS, OPEN_DESCRIBE, generatedClash, piece, ask, describeAsked, pieceAudio };

export default api;
