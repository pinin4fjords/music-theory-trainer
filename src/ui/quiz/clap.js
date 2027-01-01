// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/clap.js - the clap-back answer mode.
 *
 * Answers a q.micTask of type "clap" by clapping a heard rhythm into the
 * microphone, or tapping it on a piano key.
 *
 * Registers answer mode "clap" in ui/quiz/answer-modes.js; ui/quiz/question.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import audioInput from "../../audio-input.js";
import RG from "../../rhythm-grade.js";
import answerModes from "./answer-modes.js";
import pianoCapture from "./piano-capture.js";
import takes from "./takes.js";
import performedMode from "./performed.js";

const { pianoInput, capturePiano } = pianoCapture;
const { BLEED_TEXT, watchBleed, micTake, UNFINISHED_SILENCE_MS, finishButton, clearResult, micOff, reportMicError, playMusic, verdict, recordQuietly } = takes;

// Clap-back variant (type "clap"): play a target rhythm, then open the mic and
// grade the clapped-back rhythm against the target inter-onset intervals via
// energy-envelope onset detection (audio-input.js's startOnsetDetection feeding
// rhythm-grade.js's detectOnsets/gradeClap). When the mic is unavailable the panel
// steps aside and the self-report choices act as a match-the-notation fallback.
//
// task = { type:"clap", targetIOIs, others, beatsPerBar, autoPlayAndRespondMs },
// `others` being the gaps of the rhythms this one could be taken for; the
// rhythm plays via the question's top-level q.audio. opts.quiet (exam
// conditions) records the first take without showing it; opts.noMic does
// without the microphone; opts.onMicError takes a microphone failure
// (micTake.ready in takes.js), and opts.afterMicError runs once a failure has
// been explained here.
function renderClap(view, q, C, ctx, onResult, lockPlayback, opts) {
  const quiet = !!(opts && opts.quiet);
  const task = q.micTask;

  const SILENCE_MS = 900;       // trailing silence that ends a take with every clap in it
  const MAX_LISTEN_MS = 20000;  // hard cap so an open mic can't stay live forever
  // A held note inside the pattern is silent for its whole length, so the
  // take must wait longer than the longest gap before calling it finished.
  const quietMs = Math.max(SILENCE_MS, Math.max.apply(null, task.targetIOIs.concat([0])) * 1.5);

  function gradeTake(onsets) {
    return RG.gradeClap(task.targetIOIs, onsets, { others: task.others });
  }

  // How long a pause ends the take after `onsets`. A knock before the rhythm, or a
  // clap forgotten, leaves the learner with claps still to come.
  function pauseAfter(onsets) {
    if (onsets.length <= task.targetIOIs.length) return UNFINISHED_SILENCE_MS;
    const heard = gradeTake(onsets);
    return heard.detectedOnsets < heard.expectedOnsets || heard.missed.length ? UNFINISHED_SILENCE_MS : quietMs;
  }

  const musicMs = task.autoPlayAndRespondMs || 1500;

  let listening = false;
  const clappingDone = finishButton(C, () => finishAttempt(), () => resultEl);
  const tappingDone = finishButton(C, () => pianoTake.finish(), () => resultEl);
  const take = micTake(lockPlayback, function () { listening = false; clappingDone.hidden = true; });
  let hasClapped = false;
  let pauseMs = null; // what ends the pause under way, once it is worth asking
  let lastLoudT = 0;
  let maxEnergy = 0;
  let frames = [];

  const panel = C.el(`<div class="mic-panel mic-clap-panel"></div>`);
  const statusEl = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
  const pulseDot = C.el(`<div class="clap-pulse" aria-hidden="true"></div>`);
  const resultEl = C.el(`<div class="mic-seq-result"></div>`);
  resultEl.hidden = true;

  // Any key will do, so only as many as fit a phone.
  const piano = pianoInput(ctx, C, { from: 60, to: 67 });
  let pianoTake = null;
  let startBtn = null;

  function voidTake(reason) {
    if (!take.end()) return;
    C.setReady(startBtn, "▶ Hear & clap back");
    pulseDot.classList.remove("clap-pulse-hit");
    statusEl.textContent = "";
    resultEl.innerHTML = `<p class="seq-score bad">${BLEED_TEXT[reason]}</p>`;
    resultEl.hidden = false;
  }

  function stopPiano() {
    if (pianoTake) pianoTake.cancel();
    pianoTake = null;
    tappingDone.hidden = true;
    take.musicOver();
    take.lockReplays(false);
  }

  function teardown() {
    take.teardown();
    stopPiano();
  }

  // Tapping the rhythm on a piano key exercises the same skill as clapping it,
  // so a piano take is graded and scored like a clapped one.
  function pianoTapBtn() {
    const btn = take.pianoButton = C.button("🎹 Hear & tap it on the piano", async function () {
      stopPiano();
      btn.disabled = true;
      clearResult(panel, resultEl);
      take.lockReplays(true);
      const reset = function (why = "") {
        stopPiano();
        btn.disabled = false;
        statusEl.textContent = why;
      };
      if (!(await take.ready(ctx, statusEl, reset))) return;
      statusEl.textContent = "Listen carefully…";
      const waitMs = take.playMusic(ctx, () => playMusic(q, musicMs), reset);
      const soFar = [];
      pianoTake = capturePiano(piano, {
        onLost: reset,
        delayMs: waitMs,
        quietMs: () => pauseAfter(soFar),
        maxWaitMs: MAX_LISTEN_MS,
        maxMs: MAX_LISTEN_MS,
        onStart: function () {
          take.musicOver();
          tappingDone.hidden = false;
          statusEl.textContent = "Tap the rhythm on any key, then stop.";
        },
        onNote: function (e) {
          soFar.push(e.time);
          statusEl.textContent = "Tapping…";
        },
        onDone: function (take) {
          stopPiano();
          btn.disabled = false;
          statusEl.textContent = "";
          showResult(gradeTake(take.onsets));
        },
      });
    }, { className: "ghost take-start" });
    const wrap = C.el(`<div class="piano-tap"><div class="button-row"></div></div>`);
    wrap.firstElementChild.append(btn, tappingDone);
    wrap.appendChild(piano.host);
    return wrap;
  }

  if (micOff(opts)) {
    panel.appendChild(C.el(`<p class="muted text-small">Microphone not available, so tap it on the piano or pick the matching rhythm below.</p>`));
    panel.appendChild(pianoTapBtn());
    panel.appendChild(statusEl);
    panel.appendChild(resultEl);
    view.appendChild(panel);
    return teardown;
  }

  startBtn = document.createElement("button");
  startBtn.className = "btn mic-start-btn take-start";
  startBtn.type = "button";
  startBtn.textContent = "▶ Hear & clap back";

  function onFrame(f) {
    if (!listening || take.finished) return;
    frames.push(f.energy);
    if (f.energy > maxEnergy) maxEnergy = f.energy;
    const loud = f.energy >= Math.max(0.02, maxEnergy * 0.1);
    if (loud !== pulseDot.classList.contains("clap-pulse-hit")) pulseDot.classList.toggle("clap-pulse-hit", loud);
    if (loud) {
      if (!hasClapped || pauseMs != null) statusEl.textContent = "Clapping…";
      hasClapped = true;
      lastLoudT = f.t;
      pauseMs = null;
    } else if (hasClapped && f.t - lastLoudT >= quietMs) {
      if (pauseMs == null) {
        pauseMs = pauseAfter(onsetsSoFar());
        if (pauseMs > quietMs) statusEl.textContent = "Clap on if there is more, or press “I've finished”.";
      }
      if (f.t - lastLoudT >= pauseMs) finishAttempt();
    }
  }

  function onsetsSoFar() {
    return RG.detectOnsets(frames);
  }

  function finishAttempt() {
    if (!take.end()) return;
    C.setReady(startBtn, "▶ Play again & clap");
    pulseDot.classList.remove("clap-pulse-hit");
    statusEl.textContent = "";
    showResult(gradeTake(onsetsSoFar()));
  }

  function beginListening() {
    return take.listen(function () { return audioInput.startOnsetDetection(onFrame); }, function (err) {
      C.setReady(startBtn, "▶ Hear & clap back");
      reportMicError(opts, statusEl, err);
    });
  }

  startBtn.addEventListener("click", async function () {
    startBtn.disabled = true;
    stopPiano();
    take.lock(true);
    take.finished = false; listening = false; hasClapped = false;
    maxEnergy = 0; frames = []; lastLoudT = 0;
    clearResult(panel, resultEl);
    const reset = function () { startBtn.disabled = false; take.lock(false); };
    if (!(await take.ready(ctx, statusEl, reset, opts))) return;
    C.setBusy(startBtn, "▶ Playing…");
    statusEl.textContent = "Listen carefully…";
    const waitMs = take.playMusic(ctx, () => playMusic(q, musicMs), function (why) {
      take.teardown();
      C.setReady(startBtn, "▶ Hear & clap back");
      statusEl.textContent = why;
    });

    // Open the mic only after playback ends: on Android getUserMedia ducks any
    // sound currently playing, even on a separate context.
    take.openTimer = globalThis.setTimeout(async function () {
      take.openTimer = null;
      take.musicOver();
      if (take.finished) return;
      C.setBusy(startBtn, "🎤 Opening mic…");
      if (!(await beginListening())) return;
      frames = []; hasClapped = false; maxEnergy = 0; pauseMs = null;
      listening = true;
      clappingDone.hidden = false;
      // Piano taps through the speakers are the rhythm itself, so only app
      // playback voids a clap take.
      take.stopBleedWatch = watchBleed(ctx, false, voidTake);
      take.maxTimer = globalThis.setTimeout(finishAttempt, MAX_LISTEN_MS);
      C.setBusy(startBtn, "👏 Clap now!");
      statusEl.textContent = "Clap the rhythm back, then stop.";
    }, waitMs);
  });

  function showResult(res) {
    if (quiet) {
      teardown();
      if (take.pianoButton) take.pianoButton.disabled = true;
      recordQuietly(resultEl, startBtn, () => onResult(verdict(q, res.pass), res.feedback, res.quality));
      return;
    }
    let html = `<p class="seq-score ${res.pass ? "ok" : res.matched > 0 ? "part" : "bad"}">${res.feedback}</p>`;
    if (res.total > 0) {
      html += `<p class="muted text-small">${res.matched} of ${res.total} inter-clap gaps in time · ${res.detectedOnsets} claps detected.</p>`;
    }
    resultEl.innerHTML = html;
    resultEl.hidden = false;

    const detail = res.pass ? null : res.feedback;
    const actRow = C.el(`<div class="seq-btn-row"></div>`);
    actRow.appendChild(C.button("↺ Try again", function () {
      clearResult(panel, resultEl);
      if (startBtn) startBtn.textContent = "▶ Hear & clap back";
      statusEl.textContent = "";
    }));
    actRow.appendChild(C.button("Score it", function () {
      teardown();
      onResult(verdict(q, res.pass), detail, res.quality);
    }, { className: res.pass ? "" : "ghost" }));
    panel.appendChild(actRow);
  }

  panel.appendChild(startBtn);
  panel.appendChild(clappingDone);
  panel.appendChild(pianoTapBtn());
  panel.appendChild(pulseDot);
  panel.appendChild(statusEl);
  panel.appendChild(resultEl);
  view.appendChild(panel);
  return teardown;
}

const mode = answerModes.register(performedMode({
  id: "clap",
  rank: 20,
  claims: function (q) { return !!q.micTask && q.micTask.type === "clap"; },
  render: renderClap,
  // The choices are rhythms, one of them right.
  fallbackText: "Pick the rhythm you heard instead.",
  yourAnswer: function (kind, pickedBtn, scoreDetail) { return pickedBtn ? answerModes.stripTags(pickedBtn._choice) : scoreDetail; },
  correctAnswer: function (q) { return answerModes.stripTags(q.answer); },
}));

export default mode;
