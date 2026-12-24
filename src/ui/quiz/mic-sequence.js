/* ui/quiz/mic-sequence.js - the sung-phrase answer mode.
 *
 * Answers a q.micTask question (type "sequence", and any micTask type no other
 * mode claims) by singing a phrase into the microphone, scored by pitch
 * detection. A connected or on-screen piano offers an unscored practice take,
 * or, where micTask.mayPlay says the exam lets the phrase be played back, a
 * piano take scored the same way as a sung one.
 *
 * Registers answer mode "sequence" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import music from "../../music.js";
import notation from "../../notation.js";
import audioInput from "../../audio-input.js";
import SG from "../../sing-grade.js";
import answerModes from "./answer-modes.js";
import pianoCapture from "./piano-capture.js";
import takes from "./takes.js";
import performedMode from "./performed.js";

const { pianoInput, keyboardRange, capturePiano } = pianoCapture;
const { BLEED_TEXT, watchBleed, silence, micTake, UNFINISHED_SILENCE_MS, finishButton, clearResult, micOff, reportMicError, playMusic, verdict, recordQuietly } = takes;

// Fraction of a sung phrase's notes that must match (with the final note
// landing) for the take to count as correct - graded credit so near-success
// is rewarded rather than scored identically to singing nothing.
const PASS_FRACTION = 0.8;

function exactMidi(midi, cents) { return midi + (cents || 0) / 100; }

const NO_TAKE_TEXT = {
  silent: "No singing detected. Check the microphone and sing a little louder.",
  unclear: "Heard sound but no steady pitch. Sing each note on a clear \"la\", closer to the mic.",
  short: "Only caught part of the phrase. Sing every note, then pause.",
};
const TIMING_CELL = {
  ok: { cls: "match", label: "✓" },
  long: { cls: "miss", label: "long" },
  short: { cls: "miss", label: "short" },
};
// The last note's length is not judged, so its cell stays blank.
const UNTIMED_CELL = { cls: "exp", label: "–" };
// Below this combined score a failed take is shown as a clear miss rather
// than a partial one.
const PARTIAL_SCORE_MIN = 0.3;

// Sequence variant: play phrase → listen → score.
//
// If task.autoPlayAndRespondMs is set (echo tasks): one "Hear & respond" button
// plays q.audio() then opens the mic automatically after playback ends. The mic
// is requested on the button click (user-gesture context) and gated by a
// `listening` flag; readings collected during playback are discarded so speaker
// bleed from the piano doesn't pollute the buffer.
//
// If not set (sight-singing): a plain "Start singing" button opens the mic.
//
// Segmentation and scoring live in sing-grade.js. When task.durations is set
// (echo, memory and metred sight-singing tasks), rhythm is graded alongside
// pitch; free-time sight-singing is graded on pitch only.
//
// task.targets = [{midi, name, pitchName, octave}, ...]
// task.reading (see content/aural/helpers.js clefReadings), where present,
// shows the phrase written out in a clef the learner picks, and swaps in that
// clef's targets.
//
// opts.quiet (exam conditions) records the first take without showing it,
// and leaves out the piano practice step (but not a piano answer).
// opts.noMic does without the microphone; opts.onMicError takes a
// microphone failure (micTake.ready in takes.js), and opts.afterMicError runs
// once a failure has been explained here.
function renderMicSequence(view, q, C, ctx, onResult, lockPlayback, opts) {
  const quiet = !!(opts && opts.quiet);
  const task = q.micTask;
  const mayPlay = !!task.mayPlay;
  let targets = task.targets;
  const N = targets.length;
  const hasAutoPlay = !!(task.autoPlayAndRespondMs && q.audio);

  // How long a pause ends the take once every note has been heard.
  const SILENCE_MS = 1200;
  // A gap between notes is shorter than this.
  const PAUSE_READINGS = 4;
  const POLL_MS = 80;          // pitch detector polling interval in milliseconds (matches audio-input.js)
  // Hard stops, so an open mic can't stay live forever: with nothing heard, and
  // once the phrase has begun, which may have several long pauses in it.
  const MAX_WAIT_MS = 20000;
  const MAX_TAKE_MS = 60000;
  const PIANO_QUIET_MS = 2000;

  const singingDone = finishButton(C, () => finishAttempt(), () => resultEl);
  const take = micTake(lockPlayback, () => { singingDone.hidden = true; });
  let listening = false; // gated: ignore readings during playback
  let hasSang = false;
  let silenceCount = 0;
  let paused = null; // the take as heard when the pause under way began
  let readings = [];
  let startBtn = null;

  const panel = C.el(`<div class="mic-panel mic-sequence-panel"></div>`);
  const meter = C.pitchMeter();
  const statusEl = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
  const resultEl = C.el(`<div class="mic-seq-result"></div>`);
  resultEl.hidden = true;
  const clefButtons = [];
  // Where the exam lets the phrase be played back, a piano take answers the
  // question; otherwise playing it is a practice step only, shown but never
  // scored.
  const practiceEl = mayPlay ? null : C.el(`<div class="mic-seq-result piano-practice-result" hidden></div>`);
  const pianoDone = finishButton(C, () => pianoTake.finish(), () => practiceEl || resultEl);
  const piano = pianoInput(ctx, C, function () { return keyboardRange(targets.map(function (t) { return t.midi; })); });
  let pianoTake = null;

  function stopPiano() {
    if (pianoTake) pianoTake.cancel();
    pianoTake = null;
    pianoDone.hidden = true;
    take.musicOver();
    take.lockReplays(false);
  }

  if (task.reading && notation) {
    const picker = C.el(`<fieldset class="clef-picker"><legend>Read this phrase in</legend></fieldset>`);
    const controls = C.el(`<div class="seg" role="group" aria-label="Choose notation clef"></div>`);
    const staff = C.el(`<div class="staff-wrap sight-sing-staff"></div>`);
    const clefs = task.reading.written.clefs;

    function selectClef(clef) {
      task.reading.clef = clef;
      const reading = task.reading.byClef[clef];
      if (reading.targets !== targets) {
        targets = reading.targets;
        piano.reset();
      }
      staff.innerHTML = notation.staffHTML(task.reading.staff());
      clefButtons.forEach(function (button) {
        const selected = button.dataset.clef === clef;
        button.classList.toggle("on", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }

    clefs.forEach(function (clef) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.clef = clef;
      button.textContent = clef.charAt(0).toUpperCase() + clef.slice(1);
      button.addEventListener("click", function () { selectClef(clef); });
      controls.appendChild(button);
      clefButtons.push(button);
    });
    picker.appendChild(controls);
    picker.appendChild(staff);
    panel.appendChild(picker);
    selectClef(task.reading.clef);
  }

  function lockClefChoice(locked) {
    clefButtons.forEach(function (button) { button.disabled = locked; });
  }

  function endCue() {
    startBtn.classList.remove("mic-singing");
    C.setDone(startBtn, "🎤 Done");
  }

  // End the take and score whatever was captured. Called on trailing silence,
  // or by the watchdog if the singer never stops (or never starts).
  function finishAttempt() {
    if (!take.end()) return;
    endCue();
    statusEl.textContent = "";
    const sung = paused || heardSoFar();
    showResult(sung.notes && sung, NO_TAKE_TEXT[sung.reason], false);
  }

  function heardSoFar() {
    return SG.segment(readings, targetPhrase(), { hopMs: POLL_MS, minClarity: audioInput.MIN_CLARITY });
  }

  // A sung note takes the spelling of a target that sounds the same in any
  // octave: D minor has flats, but its raised 7th is C♯.
  function noteLabel(midi) {
    const rounded = Math.round(midi);
    const same = targets.find((t) => (t.midi - rounded) % 12 === 0);
    if (!same) return music.midiToName(rounded, task.useFlats);
    return same.pitchName + (same.octave + (rounded - same.midi) / 12);
  }

  const tolerance = task.toleranceSemitones != null ? task.toleranceSemitones : SG.DEFAULT_TOLERANCE;

  function compareHTML(label, detected, g, noTakeText) {
    const cell = (cls, text) => `<span class="seq-note ${cls}">${text}</span>`;
    const row = (heading, content, cls = "") => `<div class="seq-row ${cls}"><span class="seq-row-label">${heading}</span>${content}</div>`;
    const inOrder = (cells) => cells.join(`<span class="seq-arrow">→</span>`);
    let html = row("Expected", inOrder(targets.map((t) => cell("exp", t.name))));
    if (!detected) {
      html += row(label, `<span class="muted" style="font-style:italic">${noTakeText}</span>`);
    } else {
      const extrasAfter = (i) => g.extras.filter((e) => e.after === i).map((e) => cell("miss", noteLabel(e.midi)));
      html += row(label, inOrder(extrasAfter(-1).concat(g.perNote.flatMap(({ midi, pitch, unsung }, i) =>
        [cell(pitch, unsung ? "–" : noteLabel(midi)), ...extrasAfter(i)]))));
    }
    if (detected && g.rhythm) {
      html += row("Rhythm", inOrder(g.perNote.map(({ timing }) => {
        const { cls, label: mark } = TIMING_CELL[timing] || UNTIMED_CELL;
        return cell(cls, mark);
      })), "seq-rhythm-row");
    }
    return `<div class="seq-compare">${html}</div>`;
  }

  // Where the exam lets the phrase be played back, the examiner names the key
  // and the first note.
  const PLAY_BACK_NOTE = `You may play it back on the piano instead of singing, as the exam allows.${task.key ? ` It is in ${music.prettyAccidentals(task.key)} and starts on ${targets[0].pitchName}.` : ""}`;
  const PIANO_TEXT = mayPlay ? {
    hear: "🎹 Hear & play it back",
    play: "🎹 Play it back",
    noMic: "Microphone not available, so play it on the piano or report how it went below.",
  } : {
    hear: "🎹 Hear & practise it on the piano",
    play: "🎹 Practise it on the piano",
    noMic: "Microphone not available, so report how it went below.",
  };
  function pianoEl() {
    const box = C.el(`<div class="piano-practice"></div>`);
    if (mayPlay) box.appendChild(C.el(`<p class="muted piano-practice-note">${PLAY_BACK_NOTE}</p>`));
    const status = C.el(`<p class="mic-status" aria-live="polite" aria-atomic="true"></p>`);
    const result = practiceEl;
    const label = hasAutoPlay ? PIANO_TEXT.hear : PIANO_TEXT.play;
    const btn = take.pianoButton = C.button(label, async function () {
      stopPiano();
      btn.disabled = true;
      lockClefChoice(true);
      if (result) result.hidden = true;
      else clearResult(panel, resultEl);
      let waitMs = 0;
      if (hasAutoPlay) {
        take.lockReplays(true);
        const reset = function (why = "") {
          stopPiano();
          btn.disabled = false;
          lockClefChoice(false);
          status.textContent = why;
        };
        if (!(await take.ready(ctx, status, reset))) return;
        status.textContent = "Listen carefully…";
        waitMs = take.playMusic(ctx, () => playMusic(q, task.autoPlayAndRespondMs), reset);
      }
      const soFar = [];
      pianoTake = capturePiano(piano.source(), {
        delayMs: waitMs,
        quietMs: () => (SG.fit(soFar, targetPhrase()).notes.includes(null) ? UNFINISHED_SILENCE_MS : PIANO_QUIET_MS),
        maxWaitMs: MAX_WAIT_MS,
        maxMs: MAX_TAKE_MS,
        onStart: function () {
          take.musicOver();
          pianoDone.hidden = false;
          status.textContent = "Play the phrase, then stop.";
        },
        onNote: function (e, n) {
          soFar.push({ midi: e.midi });
          status.textContent = n > N ? `${n} notes…` : `${n} of ${N} notes…`;
        },
        onDone: function (take) {
          stopPiano();
          btn.disabled = false;
          lockClefChoice(false);
          status.textContent = "";
          const played = take.notes.length ? SG.fit(take.notes, targetPhrase()) : null;
          if (mayPlay) {
            showResult(played, "No notes played.", true);
            return;
          }
          const g = gradeTake(played);
          let html = compareHTML("You played", played, g, "No notes played.");
          if (played) html += `<p class="seq-feedback">${g.feedback}</p>`;
          html += `<p class="muted text-small" style="margin:.3em 0 0">Practice only. Now sing it to score the question.</p>`;
          result.innerHTML = html;
          result.hidden = false;
        },
      });
    }, { className: "ghost take-start" });
    const buttons = C.el(`<div class="button-row"></div>`);
    buttons.appendChild(btn);
    buttons.appendChild(pianoDone);
    box.appendChild(buttons);
    box.appendChild(piano.host);
    box.appendChild(status);
    if (result) box.appendChild(result);
    return box;
  }
  if (mayPlay || !quiet) panel.appendChild(pianoEl());

  function teardown() {
    take.teardown();
    stopPiano();
  }

  function targetPhrase() {
    return {
      midis: targets.map(function (t) { return t.midi; }),
      durations: task.durations,
      tolerance: tolerance,
    };
  }

  function gradeTake(performed) {
    return SG.grade(performed, targetPhrase(), { passFraction: PASS_FRACTION });
  }

  function showResult(detected, noTakeText, played) {
    const g = gradeTake(detected);
    let html = compareHTML(played ? "You played" : "You sang", detected, g, noTakeText);

    // Plain-text score summary, reused both in the panel and (on a wrong
    // result) in the question's reveal feedback.
    const summaryParts = [];
    if (detected) {
      const n = g.pitch.total;
      const added = g.extras.length ? `, plus ${g.extras.length} extra` : "";
      summaryParts.push((g.pitch.matched === n ? `All ${n} notes correct` : `${g.pitch.matched} of ${n} notes matched`) + added);
      if (g.intervals.total > 0) summaryParts.push(`${g.intervals.matched}/${g.intervals.total} intervals correct`);
      if (g.rhythm) summaryParts.push(`${g.rhythm.matched}/${g.rhythm.total} note lengths in time`);
      let cls = "bad";
      if (g.pass) cls = "ok";
      else if (g.combined > PARTIAL_SCORE_MIN) cls = "part";
      html += `<p class="seq-score ${cls}">${summaryParts.join(" · ")}</p>`;
      html += `<p class="seq-feedback">${g.feedback}</p>`;
      const tolText = played ? "" : ` within ${Math.round(tolerance * 100)} cents,`;
      const rhythmText = g.rhythm ? "; rhythm judged relative to your own tempo" : "";
      html += `<p class="muted text-small" style="margin:.3em 0 0">Pitch graded${tolText} in any octave${rhythmText}.</p>`;
    }

    // Graded credit: near-success earns the same "correct" the mastery model
    // records for a perfect take, so a 4-of-5 attempt promotes rather than
    // being punished like singing nothing.
    const pass = g.pass;
    let scoreDetail = null;
    if (!pass) scoreDetail = detected ? summaryParts.join(", ") + ". " + g.feedback : noTakeText;
    if (quiet) {
      teardown();
      if (take.pianoButton) take.pianoButton.disabled = true;
      recordQuietly(resultEl, startBtn, () => onResult(verdict(q, pass), scoreDetail || summaryParts.join(", "), g.quality));
      return;
    }
    resultEl.innerHTML = html;
    resultEl.hidden = false;
    const wrongAt = task.reading && detected ? g.perNote.findIndex((n) => n.pitch === "miss" && !n.unsung) : -1;
    if (wrongAt >= 0) resultEl.appendChild(rightNoteButton(wrongAt));
    const actRow = retryRow();
    actRow.appendChild(C.button("Score it", function () {
      teardown();
      // Report the actual match result, not an automatic "correct" — the reveal
      // step compares this against q.answer to grade the question. On a wrong
      // result also pass the component scores so the reveal can explain
      // *why* it was wrong instead of echoing the self-report sentinel answer.
      onResult(verdict(q, pass), scoreDetail, g.quality);
    }, { className: pass ? "" : "ghost" }));
    panel.appendChild(actRow);
  }

  // Sounds the first note sung at the wrong pitch in a line read from the page, as an
  // examiner may play and name it.
  function rightNoteButton(i) {
    const { midi, pitchName } = targets[i];
    return C.playButton(`Hear note ${i + 1}, ${pitchName}`, function () {
      silence(ctx);
      ctx.audio.note(midi, 1.2);
    });
  }

  function retryRow() {
    const actRow = C.el(`<div class="seq-btn-row"></div>`);
    actRow.appendChild(C.button("↺ Try again", function () {
      resultEl.hidden = true;
      actRow.remove();
      readings = [];
      hasSang = false;
      paused = null;
      take.finished = false;
      silenceCount = 0;
      listening = false;
      if (!startBtn) return;
      C.setReady(startBtn, hasAutoPlay ? "▶ Hear & respond" : "🎤 Sing again");
      lockClefChoice(false);
      statusEl.textContent = hasAutoPlay ? "" : "Press start, then sing the full phrase.";
    }));
    return actRow;
  }

  function voidTake(reason) {
    if (!take.end()) return;
    endCue();
    statusEl.textContent = "";
    resultEl.innerHTML = `<p class="seq-score bad">${BLEED_TEXT[reason]}</p>`;
    resultEl.hidden = false;
    panel.appendChild(retryRow());
  }

  if (micOff(opts)) {
    panel.appendChild(C.el(`<p class="muted text-small">${PIANO_TEXT.noMic}</p>`));
    panel.appendChild(resultEl);
    view.appendChild(panel);
    return teardown;
  }

  startBtn = document.createElement("button");
  startBtn.className = "btn mic-start-btn take-start";
  startBtn.type = "button";
  startBtn.textContent = hasAutoPlay ? "▶ Hear & respond" : "🎤 Start singing";
  statusEl.textContent = hasAutoPlay ? "" : "Press start, then sing the full phrase.";

  // Detector callback: the meter always updates; readings are only collected
  // once `listening` is true (i.e. after playback, when the mic is open).
  function onPitch({ midi, cents, clarity }) {
    if (take.finished) return;
    meter.update({ midi, cents });
    if (!listening) return;
    readings.push({ midi: midi == null ? null : exactMidi(midi, cents), clarity: clarity || 0 });
    const clear = midi != null;
    if (clear) {
      if (!hasSang) armWatchdog(MAX_TAKE_MS);
      hasSang = true;
      paused = null;
      silenceCount = 0;
      statusEl.textContent = "Singing…";
    } else if (hasSang) {
      silenceCount++;
      if (silenceCount < PAUSE_READINGS) return;
      if (!paused) paused = heardSoFar();
      const msLeft = (paused.complete ? SILENCE_MS : UNFINISHED_SILENCE_MS) - silenceCount * POLL_MS;
      if (msLeft <= 0) { finishAttempt(); return; }
      const next = paused.complete ? "Scoring" : "Sing on if there is more. Scoring";
      statusEl.textContent = `Pause detected. ${next} in ${Math.ceil(msLeft / 1000)}s…`;
    }
  }

  // Start the watchdog once the mic is actually open, so an unresponsive or
  // silent session can't leave the stream running indefinitely.
  function armWatchdog(ms) {
    if (take.maxTimer) clearTimeout(take.maxTimer);
    take.maxTimer = setTimeout(finishAttempt, ms);
  }

  // Open the mic (getUserMedia). Returns true on success, false if denied.
  function resetStart() {
    C.setReady(startBtn, hasAutoPlay ? "▶ Hear & respond" : "🎤 Start singing");
    lockClefChoice(false);
  }

  function beginListening() {
    return take.listen(function () { return audioInput.startPitchDetection(onPitch); }, function (err) {
      resetStart();
      reportMicError(opts, statusEl, err);
    });
  }

  function startListening() {
    listening = true;
    singingDone.hidden = false;
    take.stopBleedWatch = watchBleed(ctx, true, voidTake);
    armWatchdog(MAX_WAIT_MS);
  }

  startBtn.addEventListener("click", async function () {
    startBtn.disabled = true;
    clearResult(panel, resultEl);
    lockClefChoice(true);
    stopPiano();
    take.lock(true);
    silence(ctx);
    readings = [];
    hasSang = false;
    paused = null;
    take.finished = false;
    silenceCount = 0;
    listening = false;

    if (hasAutoPlay) {
      const reset = function () { resetStart(); take.lock(false); };
      if (!(await take.ready(ctx, statusEl, reset, opts))) return;
      // Phase 1: play the phrase with the mic CLOSED. On Android, getUserMedia
      // switches the OS audio session to communication mode, which ducks/cuts
      // any sound currently playing — even on a separate AudioContext — so the
      // melody must finish sounding before the mic opens.
      C.setBusy(startBtn, "▶ Playing…");
      statusEl.textContent = "Listen carefully…";
      const waitMs = take.playMusic(ctx, () => playMusic(q, task.autoPlayAndRespondMs), function (why) {
        take.teardown();
        resetStart();
        statusEl.textContent = why;
      });

      // Phase 2: after playback completes, open the mic during the silence.
      take.openTimer = globalThis.setTimeout(async function () {
        take.openTimer = null;
        take.musicOver();
        if (take.finished) return;
        C.setBusy(startBtn, "🎤 Opening mic…");
        if (!(await beginListening())) return;
        readings = [];
        hasSang = false;
        paused = null;
        silenceCount = 0;
        startListening();
        C.setBusy(startBtn, "🎤 Sing now!");
        startBtn.classList.add("mic-singing");
        statusEl.textContent = "Sing the phrase — stop when done.";
      }, waitMs);
    } else {
      if (!(await beginListening())) return;
      startListening();
      statusEl.textContent = "Sing the whole phrase, then pause — it will score automatically.";
    }
  });

  panel.appendChild(meter);
  panel.appendChild(startBtn);
  panel.appendChild(singingDone);
  panel.appendChild(statusEl);
  panel.appendChild(resultEl);
  view.appendChild(panel);
  return teardown;
}

const mode = answerModes.register(performedMode({
  id: "sequence",
  rank: 30,
  claims: function (q) { return !!q.micTask; },
  render: renderMicSequence,
  passFraction: PASS_FRACTION,
}));

export default mode;
