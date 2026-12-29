// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/pulse-tap.js - the tap-the-pulse answer mode.
 *
 * Answers a q.micTask of type "pulse" by tapping along with a played pulse on
 * buttons, the keyboard, or a connected piano. Needs no microphone.
 *
 * Registers answer mode "pulse" in ui/quiz/answer-modes.js; ui/quiz/question.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import RG from "../../rhythm-grade.js";
import audio from "../../audio.js";
import answerModes from "./answer-modes.js";
import pianoCapture from "./piano-capture.js";
import takes from "./takes.js";
import performedMode from "./performed.js";

const { connectedPiano } = pianoCapture;
const { micTake, clearResult, verdict, recordQuietly } = takes;

// A monotonic millisecond clock for tap/onset timing, independent of the
// injected ctx.now (which tests may stub to Date.now).
function nowMs() {
  return (globalThis.performance && globalThis.performance.now) ? globalThis.performance.now() : Date.now();
}

// When the input happened, rather than when its handler got to run. Event
// timeStamp shares performance.now()'s origin in current browsers; one that
// does not (or is missing) is far from now, so fall back to the handler time.
const MAX_EVENT_AGE_MS = 1000;
function eventMs(e) {
  const now = nowMs();
  const t = e && e.timeStamp;
  return Number.isFinite(t) && t > 0 && t <= now && now - t < MAX_EVENT_AGE_MS ? t : now;
}

// Tap-the-pulse variant (type "pulse"): a steady pulse plays and the learner
// taps along on every beat, marking the strong (first) beat of each bar. Grades
// tempo stability, tempo accuracy against the played pulse, and accent
// placement via rhythm-grade.js's gradeTaps. Needs no microphone; taps come from
// the keyboard (Space for a beat, A for the strong beat) or the two buttons.
//
// task = { type:"pulse", beatMs, totalBeats, beatsPerBar, playFn }
//
// opts.quiet (exam conditions) records the first attempt without showing it.
function renderPulseTap(view, q, C, ctx, onResult, lockPlayback, opts) {
  const quiet = !!(opts && opts.quiet);
  const task = q.micTask;
  const beatMs = task.beatMs;
  const playMs = beatMs * task.totalBeats;
  const gradeAccents = task.gradeAccents !== false;

  let taps = [];
  let accents = [];
  let velocities = [];
  let t0 = 0;
  let capturing = false;
  let finished = false;
  const take = micTake(lockPlayback);
  let endTimer = null;
  let keyHandler = null;
  let unsubscribePiano = null;

  const panel = C.el(`<div class="mic-panel mic-pulse-panel"></div>`);
  const statusEl = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
  const countEl = C.el(`<p class="pulse-count muted text-small" style="margin:.3em 0" aria-hidden="true"></p>`);
  const resultEl = C.el(`<div class="mic-seq-result"></div>`);
  resultEl.hidden = true;

  const startBtn = document.createElement("button");
  startBtn.className = "btn mic-start-btn";
  startBtn.type = "button";
  startBtn.textContent = "▶ Play pulse & tap along";

  const tapRow = C.el(`<div class="pulse-tap-row" style="display:flex;gap:10px;flex-wrap:wrap;margin:10px 0"></div>`);
  const beatBtn = tapButton("● Tap (Space)", false);
  const accentBtn = tapButton("◆ Strong beat (A)", true, "ghost");

  // Timed from the touch, not the lift: a click fires on release, which adds
  // contact time and makes longer-held accents land late. Keyboard activation
  // arrives as a detail-0 click, so it is handled there.
  function tapButton(label, isAccent, className) {
    const btn = C.button(label, function (e) { if (e.detail === 0) tapFrom(isAccent, e); }, { className: className });
    btn.addEventListener("pointerdown", function (e) { if (!e.button) tapFrom(isAccent, e); });
    return btn;
  }
  beatBtn.disabled = true;
  accentBtn.disabled = true;
  tapRow.appendChild(beatBtn);
  if (gradeAccents) tapRow.appendChild(accentBtn);

  function detachKeys() {
    if (keyHandler) { document.removeEventListener("keydown", keyHandler); keyHandler = null; }
  }

  function stop() {
    take.teardown();
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    detachKeys();
    if (unsubscribePiano) { unsubscribePiano(); unsubscribePiano = null; }
    capturing = false;
  }

  function tapFrom(isAccent, e) {
    registerTap(isAccent, null, eventMs(e));
  }

  function registerTap(isAccent, velocity, time) {
    if (!capturing || finished) return;
    taps.push((time != null ? time : nowMs()) - t0);
    accents.push(!!isAccent);
    velocities.push(velocity != null ? velocity : null);
    const strong = accents.filter(Boolean).length;
    countEl.textContent = `Taps: ${taps.length}` + (strong ? ` (${strong} strong)` : "");
    const btn = isAccent ? accentBtn : beatBtn;
    btn.classList.add("tap-flash");
    globalThis.setTimeout(function () { btn.classList.remove("tap-flash"); }, 90);
  }

  async function begin() {
    startBtn.disabled = true;
    clearResult(panel, resultEl);
    if (!(await take.ready(ctx, statusEl, function () { startBtn.disabled = false; }))) return;
    C.setBusy(startBtn, "🥁 Tapping…");
    taps = []; accents = []; velocities = []; finished = false; capturing = true;
    countEl.textContent = "Taps: 0";
    beatBtn.disabled = false;
    if (gradeAccents) accentBtn.disabled = false;
    statusEl.textContent = gradeAccents
      ? "Tap every beat, and press ◆ / A on the first beat of each bar."
      : "Tap every beat and keep the gaps even.";
    if (connectedPiano(ctx)) {
      statusEl.textContent += gradeAccents
        ? " Or tap any piano key, harder on the first beat of each bar."
        : " Or tap any piano key.";
    }
    if (ctx.midi) {
      unsubscribePiano = ctx.midi.subscribe(function (e) {
        if (e.type === "noteon") registerTap(false, e.velocity, e.time);
      });
    }
    t0 = nowMs();
    take.playMusic(ctx, () => { try { task.playFn(); } catch { /* ignore */ } }, function (why) {
      stop();
      beatBtn.disabled = true; accentBtn.disabled = true;
      C.setReady(startBtn, "▶ Play pulse & tap along");
      countEl.textContent = "";
      statusEl.textContent = why;
    });
    keyHandler = function (e) {
      if (e.repeat || !answerModes.shortcutReaches(e, beatBtn)) return;
      if (e.code === "Space" || e.key === " ") { e.preventDefault(); tapFrom(false, e); }
      else if (gradeAccents && (e.key === "a" || e.key === "A")) { e.preventDefault(); tapFrom(true, e); }
    };
    document.addEventListener("keydown", keyHandler);
    endTimer = globalThis.setTimeout(finishAttempt, playMs + 500);
  }

  function finishAttempt() {
    if (finished) return;
    finished = true;
    stop();
    beatBtn.disabled = true; accentBtn.disabled = true;
    C.setReady(startBtn, "▶ Play again & tap");
    statusEl.textContent = "";
    showResult(RG.gradeTaps({
      taps: taps,
      accents: gradeAccents ? accentsWithTouch(accents, velocities) : null,
      targetBeatMs: beatMs,
      startMs: audio.START_LEAD_SEC * 1000,
      totalBeats: task.totalBeats,
      lastNoteBeat: task.lastNoteBeat,
      beatsPerBar: task.beatsPerBar,
    }));
  }

  function pct(x) { return Math.round((x || 0) * 100); }

  function showResult(res) {
    if (quiet) {
      stop();
      recordQuietly(resultEl, startBtn, () => onResult(verdict(q, res.pass), res.feedback, res.quality));
      return;
    }
    const rows = [`<div class="seq-row"><span class="seq-row-label">Steadiness</span><span class="seq-note ${res.ok.stability ? "match" : "miss"}">${pct(res.tempoStability)}%</span></div>`];
    if (res.tempoAccuracy != null) rows.push(`<div class="seq-row"><span class="seq-row-label">Tempo</span><span class="seq-note ${res.ok.tempo ? "match" : "miss"}">${pct(res.tempoAccuracy)}%</span></div>`);
    if (res.accent != null) rows.push(`<div class="seq-row"><span class="seq-row-label">Strong beat</span><span class="seq-note ${res.ok.accent ? "match" : "miss"}">${pct(res.accent)}%</span></div>`);
    const bpm = res.bpm ? ` · ~${Math.round(res.bpm)} bpm` : "";
    resultEl.innerHTML = `<div class="seq-compare">${rows.join("")}</div>`
      + `<p class="seq-score ${res.pass ? "ok" : "bad"}">${res.feedback}${bpm}</p>`;
    resultEl.hidden = false;

    const detail = res.pass ? null : res.feedback;
    const actRow = C.el(`<div class="seq-btn-row"></div>`);
    actRow.appendChild(C.button("↺ Try again", function () {
      clearResult(panel, resultEl); countEl.textContent = "";
      startBtn.textContent = "▶ Play pulse & tap along";
    }));
    actRow.appendChild(C.button("Score it", function () {
      stop();
      onResult(verdict(q, res.pass), detail, res.quality);
    }, { className: res.pass ? "" : "ghost" }));
    panel.appendChild(actRow);
  }

  startBtn.addEventListener("click", begin);

  panel.appendChild(statusEl);
  panel.appendChild(startBtn);
  panel.appendChild(tapRow);
  panel.appendChild(countEl);
  panel.appendChild(resultEl);
  view.appendChild(panel);
  return stop;
}

// Piano taps take their strong-beat marking from touch; taps from the
// buttons or keyboard keep their explicit marking.
function accentsWithTouch(accents, velocities) {
  const strong = RG.strongByVelocity(velocities);
  return accents.map(function (a, i) { return velocities[i] == null ? a : strong[i]; });
}

const mode = answerModes.register(performedMode({
  id: "pulse",
  rank: 20,
  claims: function (q) { return !!q.micTask && q.micTask.type === "pulse"; },
  render: renderPulseTap,
  usesMic: false,
}));

export default mode;
