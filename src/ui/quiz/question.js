// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/question.js - the parts of a question every practising view shows:
 * its prompt, its sound, and the feedback once it has been answered.
 * It imports every answer mode, so that each registers with answer-modes.js.
 *
 * Default export: the module's API object.
 *   promptEl(C, q)                  the prompt, with its text alternative
 *   mount(ctx, view, q, { point, introduce, onFirst, onHint, onDone, onPart, onWaiting, helped, onHelp })
 *        -> { mode, prompt, answers, answer, stop, assisted }: puts the whole question in
 *        `view`, plays it after its lead (unless mode.audioOnRequest) and runs its tries. With
 *        sound off, a question that needs it says so. The
 *        callbacks are those of attempts.js, and onPart and onWaiting are the mode's.
 *        introduce(q), optional, returns notes to put above the prompt, and
 *        above each part of a set.
 *        `answers` is the element to add the feedback to.
 *        `answer` is what the mode's mount() returned; stop() releases the
 *        number keys and any microphone, and has run by the time onDone does.
 *        assisted(graded) says whether the line to follow was singled out before
 *        the answer, or, for a `graded` take, before the take began. `helped`
 *        says it already had been, and onHelp() runs when it first is.
 *   soundRow(ctx, q, plays)         a row of buttons to hear an answered question again,
 *        with those that single out its line and those that would have given its
 *        answer away (`afterwards`), or null if it has no sound. `plays`, optional, is a
 *        list of functions that each play a phrase of it
 *   answeredRow(ctx, q)             the same without what mount()'s own buttons still play
 *   slip(ctx, q, picked) -> { ids, html }: what a wrong choice gets wrong, from
 *        its diagnosis (with its misconception ids) or else its own note
 *   reveal({ C, q, mode, prompt, answer, kind, tries, scoreDetail, slipHtml, lateNote, note })
 *        locks the answer controls, rings `q.rings` on the music of `prompt` and returns the
 *        feedback element.
 *        `slipHtml` explains the first answer, and `lateNote` follows "Got it
 *        on try 2." `note`, optional, is plain text to follow the verdict.
 */
import audio from "../../audio.js";
import strands from "../../core/strands.js";
import auralTest from "../../core/aural-test.js";
import attempts from "./attempts.js";
import modes from "./answer-modes.js";
import "./choice.js";
import "./build.js";
import "./mic-sequence.js";
import "./multi-echo.js";
import "./pulse-tap.js";
import "./clap.js";
import "./extract.js";
import "./describe.js";
import rings from "./rings.js";
import takes from "./takes.js";
import lineHelp from "./line-help.js";
import leadIn from "./lead-in.js";

// --- Slower replay ---------------------------------------------------------

// Factor by which a "Replay slower" press stretches note timing.
const SLOW_REPLAY_FACTOR = 1.5;

// Argument indices (per method) that carry a timing value in seconds/beats -
// step, dur, or beatSec - rather than a note list or gain. Content calls
// audio.js through its API object at call time, so wrapping these methods for
// the duration of one playback call is enough to stretch a fixed q.audio()
// closure's timing without either audio.js or the closure itself knowing about
// "slow" mode.
const TIMING_ARG_INDICES = {
  sequence: [1, 2],        // (notes, step, dur, velocities)
  sequenceRhythm: [2],     // (notes, durations, beatSec, velocities)
  sequencePair: [2, 3],    // (notes1, notes2, step, dur)
  note: [1],               // (n, dur)
  chord: [1],              // (notes, dur)
  events: [1],             // (list, beatSec)
};

// Run `fn` with the timing methods temporarily scaled by `factor`, then restore
// the originals - even if fn throws. A phase scheduled with after() fires once
// the originals are back, so its delay is stretched and the phase itself
// re-enters stretched mode when it runs.
function withStretchedAudio(factor, fn) {
  const originals = { after: audio.after };
  audio.after = function (phase, ms) {
    return originals.after(function () { withStretchedAudio(factor, phase); }, ms * factor);
  };
  Object.keys(TIMING_ARG_INDICES).forEach(function (name) {
    originals[name] = audio[name];
    audio[name] = function (...args) {
      TIMING_ARG_INDICES[name].forEach(function (i) {
        if (typeof args[i] === "number") args[i] = args[i] * factor;
      });
      return originals[name](...args);
    };
  });
  try { fn(); } finally { Object.assign(audio, originals); }
}

function safe(fn) {
  try { fn(); } catch { /* audio and microphone failures must not break the question */ }
}

function playAudio(ctx, q, slower) {
  takes.silence(ctx);
  if (!q.audio) return;
  if (slower) withStretchedAudio(SLOW_REPLAY_FACTOR, function () { safe(q.audio); });
  else safe(q.audio);
}

const playLine = (ctx, q) => (balance) => {
  takes.silence(ctx);
  safe(() => q.line.hear(balance));
};

// Help with following q.line, and whether it has been used. Help counts once it
// sounds, which may be after a wait for the piano, or never.
function lineHelper(ctx, q, helped, onHelp) {
  let used = helped;
  let usedBeforeTake = helped;
  const play = playLine(ctx, q);
  const panel = lineHelp.panel(ctx.C, q.line, (balance) => {
    play(balance);
    if (balance === "even") return;
    ctx.audio.ready().then((sounding) => {
      if (!sounding || used) return;
      used = true;
      onHelp();
    });
  });
  return Object.assign(panel, {
    takeStarts: () => { usedBeforeTake = used; },
    assisted: (graded) => (graded ? usedBeforeTake : used),
  });
}

function lineButtons(ctx, q) {
  return q.line ? lineHelp.buttons(ctx.C, q.line, playLine(ctx, q)) : [];
}

// Whether `q` is a line to sing from the page. Its own music is only what comes
// before the singing, so its `afterwards` have the line itself.
const isReading = (q) => !!q.micTask && !!q.micTask.reading;

// A row of buttons for the functions in `plays`, `extras` and what `q` keeps for after
// its answer. The first of `plays` follows the question's key chord and starting note.
function rowOf(ctx, q, plays, extras) {
  const button = (label, audio) => ctx.C.playButton(label, () => playAudio(ctx, { audio }, false));
  const led = (audio) => (q.lead && q.lead.chord ? leadIn.before(ctx.audio, { audio, lead: leadIn.opening(q.lead) }).audio : audio);
  const buttons = [
    ...plays.map((play, i) => button(plays.length > 1 ? `Hear phrase ${i + 1}` : "Hear it", i ? play : led(play))),
    ...extras,
    ...(q.afterwards || []).map(({ label, play }) => button(label, play)),
  ];
  if (!buttons.length) return null;
  const row = ctx.C.el(`<div class="button-row"></div>`);
  row.append(...buttons);
  return row;
}

function soundRow(ctx, q, music = auralTest.musicOf(q)) {
  const plays = isReading(q) ? [] : music;
  return rowOf(ctx, q, plays, plays.length ? lineButtons(ctx, q) : []);
}

const answeredRow = (ctx, q) => rowOf(ctx, q, q.audio ? [] : auralTest.musicOf(q), []);

function promptEl(C, q) {
  const prompt = C.el(`<div class="quiz-prompt"></div>`);
  prompt.innerHTML = q.prompt;
  if (q.a11yText) {
    prompt.setAttribute("aria-label", q.a11yText);
    prompt.setAttribute("role", "group");
  }
  return prompt;
}

function playback(ctx, view, q, mode, extras) {
  const buttons = q.audio ? [...playButtons(ctx, q, mode), ...extras] : [];
  if (buttons.length) {
    const row = ctx.C.el(`<div class="button-row"></div>`);
    row.append(...buttons);
    view.appendChild(row);
  }
  if (!ctx.audio.isEnabled()) {
    if (strands.needsSound(q)) ctx.C.offerSound(view, { needed: true, onOn: () => playAudio(ctx, q, false) });
  } else if (!mode.audioOnRequest) playAudio(ctx, q, false);
  return buttons;
}

function playButtons(ctx, q, mode) {
  const C = ctx.C;
  const play = C.playButton("Hear it", () => playAudio(ctx, q, false));
  if (!mode.audioOnRequest) play.setAttribute("aria-label", "Replay the sound for this question");
  const buttons = [play];
  if (mode.slowReplay || q.slowReplay) {
    const slow = C.playButton("Replay slower", () => playAudio(ctx, q, true));
    if (!mode.audioOnRequest) slow.setAttribute("aria-label", "Replay the sound more slowly");
    buttons.push(slow);
  }
  return buttons;
}

// Buttons for the parts of what a question with a lead plays: its music alone, or
// for a line to sing at sight, what the singer starts from. `q` has its lead apart.
function leadButtons(ctx, q) {
  if (!q.lead || !q.audio) return [];
  const { C } = ctx;
  const reading = isReading(q);
  if (reading && !q.singAlongWith) return [];
  const play = reading ? () => leadIn.play(ctx.audio, leadIn.opening(q.lead)) : q.audio;
  const button = C.playButton(reading ? "Key chord and starting note" : "Music only", () => playAudio(ctx, { audio: play }, false));
  return [button];
}

function mount(ctx, view, asked, { point, introduce = (_q) => [], onFirst, onHint, onDone, onPart = undefined, onWaiting = undefined, draft = undefined, onDraft = undefined, helped = false, onHelp = () => {} }) {
  const q = leadIn.before(ctx.audio, asked);
  const mode = modes.forQuestion(q);
  view.append(...introduce(q));
  const prompt = view.appendChild(promptEl(ctx.C, q));
  const { sound, answers } = mode.arrange ? mode.arrange(ctx.C, view, prompt) : { sound: view, answers: view };
  const replays = playback(ctx, sound, q, mode, leadButtons(ctx, asked));
  if (q.singAlongWith) {
    sound.appendChild(ctx.C.el(`<p class="muted text-small">To practise with ${q.singAlongWith}, choose <b>Hear it</b> and sing along. That is not marked.</p>`));
  }
  const help = q.line ? lineHelper(ctx, q, helped, onHelp) : null;
  if (help) {
    sound.appendChild(help.el);
    replays.push(...help.buttons);
  }
  let detachKeys = null;
  let bringPianoBack = () => {};
  const stop = () => {
    if (detachKeys) detachKeys();
    detachKeys = null;
    bringPianoBack();
    if (answer.stop) safe(answer.stop);
  };
  const reveal = attempts.start({
    q, mode, ctx, view: answers, point, onFirst, onHint,
    controls: () => answer,
    onDone: (...result) => { stop(); if (help) help.settle(); onDone(...result); },
  });
  const lockPlayback = (locked) => {
    if (locked && help) help.takeStarts();
    replays.forEach((b) => { b.disabled = locked; });
  };
  const answer = mode.mount(answers, q, ctx.C, ctx, reveal, lockPlayback, { onPart, onWaiting, introduce, draft, onDraft });
  if (mode.numberKeys) detachKeys = modes.numberKeys(answer.choiceButtons, (b) => reveal(b._choice === q.answer ? "correct" : "wrong", b));
  // What is heard could be matched on the keys. Last, so that a question that fails to mount can't keep the piano away.
  if (strands.needsSound(q)) bringPianoBack = ctx.piano.putAway();
  return { mode, prompt, answers, answer, stop, assisted: (graded) => !!help && help.assisted(graded) };
}

function slip(ctx, q, picked) {
  let diag = null;
  try { diag = ctx.diagnose.diagnose(q, picked); } catch { /* feedback goes on without it */ }
  return diag || { ids: [], html: (q.meta.choiceNotes || {})[picked] || "" };
}

function reveal({ C, q, mode, prompt, answer, kind, tries, scoreDetail, slipHtml, lateNote = "", note = "" }) {
  answer.choiceButtons.forEach((c) => {
    c.disabled = true;
    if (c._choice === q.answer) c.classList.add("correct");
  });
  if (answer.idkBtn) answer.idkBtn.disabled = true;

  const correct = kind === "correct";
  const lateText = correct && tries > 1 ? [`Got it on try ${tries}.`, lateNote].filter(Boolean).join(" ") : "";
  const praise = lateText || (mode.praise ? mode.praise(scoreDetail, q) : "Correct");
  const verdict = correct ? `<span class="ok">✓ ${praise}</span>` : mode.verdict(kind, q, scoreDetail);
  const advice = correct && mode.advice ? mode.advice(scoreDetail) : "";
  const slipLine = slipHtml ? `<div class="why-line diag-line">${tries > 1 ? "<b>Your first answer:</b> " : ""}${slipHtml}</div>` : "";
  const why = q.explanation ? `<div class="why-line">${q.explanation}</div>` : "";
  const cls = correct ? "good" : kind === "wrong" ? "bad" : "idk";
  C.announce((scoreDetail && scoreDetail.heard ? scoreDetail.heard + " " : "")
    + (correct ? (lateText || `${praise}.`) + " " : mode.missAnnouncement(q, scoreDetail))
    + (advice ? advice + " " : "")
    + (note ? note + " " : "")
    + (q.explanation ? modes.stripTags(q.explanation) : ""));
  // Not a live region: the announcement speaks the verdict once.
  const box = C.el(`<div class="reveal feedback ${cls}">${verdict}${advice ? `<div class="why-line">${advice}</div>` : ""}${note ? `<div class="why-line">${note}</div>` : ""}${slipLine}${why}${mode.revealHtml(q, kind)}</div>`);
  if (q.rings) {
    rings.show(prompt, q.rings);
    box.insertBefore(rings.key(C, q.rings), box.querySelector(".why-line"));
  }
  return box;
}

const api = { promptEl, soundRow, answeredRow, mount, slip, reveal };

export default api;
