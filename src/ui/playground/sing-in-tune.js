/* ui/playground/sing-in-tune.js - "Sing in tune": hear a short line, then sing it
 * with a picture of your pitch beside the notes as you go.
 *
 * Each note waits until it has been held in tune, so there is nothing to fail.
 * The microphone is closed while the app plays, so that it hears only the singer.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";
import audioInput from "../../audio-input.js";
import ladder from "../../content/vocal-ladder.js";
import pitchGuide from "../../core/pitch-guide.js";
import takes from "../quiz/takes.js";

const STEP_SEC = 0.8;
const LONG_SEC = 1.6;
const SETTLE_MS = 300;
// The microphone closes after this long with no note heard, and after this long in all.
const QUIET_MS = 20000;
const LISTEN_MS = 180000;
// Readings that must agree before the advice changes, so that it can be read.
const STEADY_READINGS = 3;

const WIDTH = 340;
const HEIGHT = 200;
// The fewest semitones the picture spans, and the room above and below the line.
const LEAST_SPAN = 6;
const MARGIN = 2;

// Where the learner is, kept while the app is open.
const at = { voice: "middle", exercise: 0, start: 0 };

const pretty = (note) => M.prettyAccidentals(M.spelledName(note));

// The notes as bands, higher for higher pitch and as deep as the pitch that counts
// as in tune, with the voice as a dot in the column of the note being sung.
function drawing(C, notes) {
  const midis = notes.map(M.spelledToMidi);
  const low = Math.min(...midis);
  const high = Math.max(...midis);
  const span = Math.max(LEAST_SPAN, high - low + 2 * MARGIN);
  const scale = HEIGHT / span;
  const y = (midi) => HEIGHT / 2 - (midi - (low + high) / 2) * scale;
  const column = WIDTH / notes.length;
  const band = Math.min(120, column * 0.84);
  const left = (i) => column * (i + 0.5) - band / 2;
  const depth = 2 * pitchGuide.IN_TUNE * scale;
  const rect = (cls, i, width) => `<rect class="${cls}" x="${left(i)}" y="${y(midis[i]) - depth / 2}" width="${width}" height="${depth}" rx="2"/>`;
  const el = C.el(`<svg class="sing-guide" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="The notes to sing: ${notes.map(pretty).join(", ")}">
    ${notes.map((note, i) => `<g class="sing-note">${rect("sing-held", i, 0)}${rect("sing-band", i, band)}<text x="${column * (i + 0.5)}" y="${y(midis[i]) - depth / 2 - 5}">${pretty(note)}</text></g>`).join("")}
    <circle class="sing-voice" r="7" visibility="hidden"/></svg>`);
  const groups = [...el.querySelectorAll(".sing-note")];
  const voice = el.querySelector(".sing-voice");

  return {
    el,
    show(place, held, heard) {
      groups.forEach((g, i) => {
        g.classList.toggle("done", i < place);
        g.classList.toggle("now", i === place);
        g.querySelector(".sing-held").setAttribute("width", String(band * (i < place ? 1 : i === place ? held : 0)));
      });
      voice.setAttribute("visibility", heard ? "visible" : "hidden");
      if (!heard) return;
      voice.classList.toggle("in-tune", heard.inTune);
      voice.setAttribute("cx", String(column * (place + 0.5)));
      voice.setAttribute("cy", String(Math.max(8, Math.min(HEIGHT - 8, y(heard.midi)))));
    },
  };
}

function render(view, ctx) {
  const { C, audio } = ctx;
  const { VOICES, EXERCISES } = ladder;
  const canListen = audioInput.isAvailable();
  const take = takes.micTake(null);
  let state = "idle"; // "playing" and "listening" while a line is being sung
  let notes, midis, guide, picture, closeBy;
  let advice = { text: "", readings: 0 };

  view.appendChild(C.el(`<p class="muted">Hear a short line, then sing it. The dot is your voice: move it into the band and hold it there. Any octave is fine, and nothing is marked.</p>`));
  const card = view.appendChild(C.el(`<div class="card"><div class="pg-opts"></div><h2 class="card-title" tabindex="-1"></h2><p class="sing-tip"></p>
    <div class="sing-picture"></div><p class="sing-reading muted text-small"></p><p class="sing-status" role="status"></p>
    <ul class="sing-notes" aria-label="How each note was tuned" hidden></ul><div class="explainer-controls"></div></div>`));
  const part = (cls) => /** @type {HTMLElement} */ (card.querySelector(cls));
  const [title, tip, reading, status, results] = [".card-title", ".sing-tip", ".sing-reading", ".sing-status", ".sing-notes"].map(part);

  const exercise = C.selectField("sing-exercise", "Exercise", EXERCISES.map((e, i) => [String(i), `${i + 1}. ${e.title}`]), String(at.exercise),
    (value) => choose({ exercise: Number(value) }));
  part(".pg-opts").append(exercise, C.selectField("sing-voice", "Your voice", VOICES.map(({ id, label }) => [id, label]), at.voice,
    (value) => choose({ voice: value, start: 0 })));

  const sing = C.button("", () => (state === "idle" ? start() : stop("")));
  const hear = C.playButton("Hear it", () => (state === "listening" ? remind() : play(midis)));
  const move = C.button("Start on another note", () => choose({ start: at.start + 1 }), { className: "ghost" });
  const next = C.button("Next exercise", () => {
    choose({ exercise: at.exercise + 1 });
    C.focus(title);
  }, { className: "ghost" });
  if (canListen) part(".explainer-controls").append(sing);
  part(".explainer-controls").append(hear, move, next);

  function choose(change) {
    take.teardown();
    takes.silence(ctx);
    Object.assign(at, change);
    exercise.querySelector("select").value = String(at.exercise);
    const { starts } = VOICES.find((v) => v.id === at.voice);
    const chosen = EXERCISES[at.exercise];
    notes = ladder.notes(chosen, starts[at.start % starts.length]);
    midis = notes.map(M.spelledToMidi);
    title.textContent = chosen.title;
    tip.textContent = chosen.tip;
    picture = drawing(C, notes);
    part(".sing-picture").replaceChildren(picture.el);
    next.hidden = at.exercise === EXERCISES.length - 1;
    clear();
    enter("idle", canListen ? "" : "This browser has no microphone to listen with, but you can still hear each line and sing along.");
  }

  function clear() {
    guide = pitchGuide.create(midis, EXERCISES[at.exercise].holdMs);
    results.hidden = true;
    picture.show(-1, 0, null);
  }

  function enter(now, text) {
    state = now;
    sing.textContent = now === "idle" ? "🎤 Hear it, then sing" : "Stop";
    hear.innerHTML = now === "listening" ? "▶ Hear this note" : "▶ Hear it";
    hear.disabled = now === "playing";
    reading.textContent = "";
    status.textContent = text;
  }

  // Plays `line` and returns how long to wait for it to have died away.
  function play(line) {
    const last = line.length > 1 ? STEP_SEC : LONG_SEC;
    audio.sequence(line, STEP_SEC, last);
    return (audio.START_LEAD_SEC + (line.length - 1) * STEP_SEC + last) * 1000 + SETTLE_MS;
  }

  function stop(why) {
    const playing = state === "playing";
    take.teardown();
    if (playing) takes.silence(ctx);
    enter("idle", why);
    picture.show(-1, 0, null);
  }

  function start() {
    if (!audio.isEnabled()) {
      C.offerSound(card, { onOn: start });
      return;
    }
    clear();
    closeBy = Date.now() + LISTEN_MS;
    playThenListen(midis);
  }

  function remind() {
    take.teardown();
    playThenListen([midis[guide.place()]]);
  }

  async function playThenListen(line) {
    take.finished = false;
    enter("playing", "Listen…");
    picture.show(guide.place(), guide.held(), null);
    if (!(await take.ready(ctx, status, () => enter("idle", "")))) return;
    status.textContent = "Listen…";
    const ms = take.playMusic(ctx, () => play(line), stop);
    take.openTimer = setTimeout(async () => {
      take.openTimer = null;
      take.musicOver();
      const listening = await take.listen(() => audioInput.startPitchDetection(onPitch),
        (err) => stop(takes.micErrorMessage(err, "")));
      if (!listening) return;
      enter("listening", ask());
      closeAfterQuiet();
    }, ms);
  }

  function closeAfterQuiet() {
    clearTimeout(take.maxTimer);
    take.maxTimer = setTimeout(() => stop("The microphone is off. Start again when you're ready."), Math.min(QUIET_MS, closeBy - Date.now()));
  }

  function ask() {
    const place = guide.place();
    const which = midis.length > 1 ? `Note ${place + 1} of ${midis.length}: sing` : "Sing";
    return `${which} ${pretty(notes[place])}${place ? "" : ", in any octave"}.`;
  }

  function advise(text) {
    advice = { text, readings: advice.text === text ? advice.readings + 1 : 1 };
    if (advice.readings === STEADY_READINGS) status.textContent = text;
  }

  function onPitch({ midi, cents }) {
    if (state !== "listening") return;
    const heard = guide.feed(midi == null ? null : midi + cents / 100);
    if (!heard) {
      picture.show(guide.place(), guide.held(), null);
      reading.textContent = "";
      advise(ask());
      return;
    }
    closeAfterQuiet();
    if (guide.place() === midis.length) {
      finish();
      return;
    }
    picture.show(guide.place(), guide.held(), heard.moved ? null : heard);
    reading.textContent = Math.abs(heard.away) < 1 ? pitchGuide.centsText(heard.away) : "";
    if (heard.moved) status.textContent = ask();
    else advise(pitchGuide.wayTo(heard.away));
  }

  function finish() {
    take.teardown();
    const offsets = guide.offsets();
    enter("idle", `${midis.length > 1 ? `You sang all ${midis.length} notes.` : "You held it."} ${pitchGuide.remark(offsets)}`);
    picture.show(midis.length, 0, null);
    results.innerHTML = offsets.map((o, i) => `<li><b>${pretty(notes[i])}</b> ${pitchGuide.centsText(o)}</li>`).join("");
    results.hidden = false;
  }

  choose({});
  return () => take.teardown();
}

const api = { render };

export default api;
