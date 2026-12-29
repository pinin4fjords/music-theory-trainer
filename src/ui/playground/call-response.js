// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/playground/call-response.js - "Call and response": hear a phrase of a
 * real melody and play it back, a note longer each round, until a note is
 * missed or the phrase is complete. Then the phrase and its composer are shown.
 *
 * The answer comes from the connected MIDI piano or the on-screen keyboard,
 * and only its pitches count.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";
import rngApi from "../../core/rng.js";
import echoGame from "../../core/echo-game.js";
import phrases from "../../content/phrases.js";
import phraseEngine from "../../content/aural/phrase-engine.js";
import helpers from "../../content/aural/helpers.js";
import extractView from "../quiz/extract-view.js";
import leadIn from "../quiz/lead-in.js";
import playableStaff from "../playable-staff.js";
import pianoCapture from "../quiz/piano-capture.js";

const { keyModeLabel } = helpers;
const NEXT_ROUND_MS = 1100;
// How far into the last note a player may come in.
const EARLY_MS = 200;

// The seed that orders the phrases and the place reached, kept while the app
// is open so that coming back brings a new phrase.
let turn = null;

const pretty = M.prettyName;
const count = (n) => `${n} ${n === 1 ? "note" : "notes"}`;

function nextPhrase(ctx) {
  if (!turn) turn = { seed: ctx.rng.create(ctx.seed).seed, at: 0 };
  const grade = ctx.playGrade ?? ctx.store.settings().grade;
  const order = rngApi.create(turn.seed).shuffle(phrases.pieces(grade));
  return order.length ? phrases.build(grade, order[turn.at++ % order.length]) : null;
}

// What was played, named as the phrase's key would write it.
function missText({ key, mode, notes }, place, midi) {
  const { midi: wanted, note } = notes[place];
  const played = phraseEngine.nameNote(midi, key, mode);
  return `Note ${place + 1}, coloured above, is ${pretty(note)}. You played ${pretty(played)}${(midi - wanted) % 12 === 0 ? " in a different octave" : ""}.`;
}

function render(view, ctx) {
  const { C, audio, notation: N } = ctx;
  const phrase = nextPhrase(ctx);
  if (!phrase) {
    view.appendChild(C.musicMissing());
    return;
  }
  const midis = phrase.notes.map((n) => n.midi);
  const start = pretty(phrase.notes[0].note);
  const lead = { chord: phrase.chord, note: midis[0] };
  let game = echoGame.create(midis);
  const piano = pianoCapture.pianoInput(ctx, C, pianoCapture.keyboardRange(midis));
  const { onScreen } = piano;
  // "calling" while the round sounds, when a player may already join in and a
  // slip costs nothing; "answering" after it; "idle" otherwise.
  let state = "idle";
  // Until the tune is shown, it is to be found by ear on the keys here.
  let bringPianoBack = ctx.piano.putAway();

  view.appendChild(C.el(`<p class="muted">Hear the start of a real tune and play it back. Each time you get it right, it grows by a note. Any speed is fine: only the pitches count.</p>`));

  const card = view.appendChild(C.el(`<div class="card"><h2 class="card-title" tabindex="-1">Your turn</h2>
    <p>The tune is in <b>${M.prettyAccidentals(keyModeLabel(phrase))}</b> and starts on <b>${start}</b>. You hear the key chord and that note first.${onScreen ? " Its key is marked below." : ""}</p>
    <p class="echo-status" role="status"></p><div class="explainer-controls"></div></div>`));
  const status = card.querySelector(".echo-status");
  const hear = C.playButton("Start", () => call(game.length() === 2));
  card.querySelector(".explainer-controls").appendChild(hear);
  card.appendChild(piano.host);

  const reveal = view.appendChild(C.el(`<div class="card echo-reveal" hidden><h2 class="card-title" tabindex="-1"></h2><div class="staff-wrap echo-tune"></div>
    <p class="echo-miss"></p><div class="staff-wrap echo-played" hidden></div>
    <div class="explainer-controls"></div></div>`));
  const tune = reveal.querySelector(".echo-tune");
  const played = /** @type {HTMLElement} */ (reveal.querySelector(".echo-played"));
  reveal.querySelector(".explainer-controls").append(
    C.playButton("Hear the whole phrase", () => playableStaff.play(audio, tune, { sound: sound(phrase.notes.length, 0), beatSec: 1, starts: startsOf() })),
    C.button("Try it again", again),
    C.button("Another tune", () => ctx.router.refresh(), { className: "ghost" }),
  );
  extractView.addCredit(C, reveal, phrase.credit);

  // The note each written event belongs to: more than one where a note is tied over a bar line.
  const noteAt = (i) => phrase.written.places.filter((place) => place <= i).length - 1;
  const startsOf = () => phrase.written.events.flatMap((e, i) => (e.rest ? [] : [phrase.notes[noteAt(i)].at * phrase.beatSec]));

  function tuneSpec(missed) {
    const { events, timeSignature, barlines, beams } = phrase.written;
    return { clef: "treble", keySignature: M.keySignature(phrase.key, phrase.mode), accidentals: "bar", timeSignature, barlines, beams,
      notes: events.map((e, i) => ({ ...phrase.notes[noteAt(i)].note, ...e, picked: !e.rest && noteAt(i) === missed })) };
  }

  // The first `n` notes as audio events timed in seconds, from `from`.
  function sound(n, from) {
    return phrase.notes.slice(0, n).map((e) => ({ at: from + e.at * phrase.beatSec, beats: e.beats * phrase.beatSec, notes: [e.midi] }));
  }

  function call(withLead) {
    const intro = withLead ? leadIn.schedule(lead) : { list: [], ms: 0 };
    const notes = sound(game.length(), intro.ms / 1000);
    state = "calling";
    game.begin();
    hear.innerHTML = "▶ Hear it again";
    status.textContent = `Listen: ${count(game.length())}.`;
    audio.events([...intro.list, ...notes], 1);
    audio.after(() => {
      if (state !== "calling") return;
      state = "answering";
      if (!game.place()) status.textContent = `Now play all ${count(game.length())}, from ${start}.`;
    }, notes[notes.length - 1].at * 1000 + EARLY_MS);
  }

  function heard(e) {
    if (e.type !== "noteon" || state === "idle") return;
    const place = game.place();
    const result = game.play(e.midi);
    if (result === "on") {
      status.textContent = `${game.place()} of ${game.length()}`;
    } else if (result === "round") {
      state = "idle";
      status.textContent = "That's it. One more note this time.";
      audio.after(() => call(false), NEXT_ROUND_MS);
    } else if (result === "won") {
      finish(null);
    } else if (state === "calling") {
      game.begin();
    } else {
      finish({ place, midi: e.midi });
    }
  }

  function finish(miss) {
    state = "idle";
    bringPianoBack();
    const kept = miss ? game.length() - 1 : game.length();
    card.hidden = true;
    reveal.hidden = false;
    reveal.querySelector("h2").textContent = !miss ? `All ${count(kept)}, by ear`
      : kept > 1 ? `You played back ${count(kept)}` : "Here is the tune";
    reveal.querySelector(".echo-miss").textContent = miss ? missText(phrase, miss.place, miss.midi) : "";
    tune.innerHTML = N.staffHTML(tuneSpec(miss ? miss.place : -1));
    played.hidden = !miss;
    if (miss) {
      played.innerHTML = N.staffHTML({ clef: "treble", keySignature: M.keySignature(phrase.key, phrase.mode), notes: [
        { ...phrase.notes[miss.place].note, text: "tune" },
        { ...phraseEngine.nameNote(miss.midi, phrase.key, phrase.mode), text: "you" },
      ] });
    }
    C.focus(reveal.querySelector("h2"));
  }

  function again() {
    bringPianoBack = ctx.piano.putAway();
    game = echoGame.create(midis);
    reveal.hidden = true;
    card.hidden = false;
    hear.innerHTML = "▶ Start";
    status.textContent = "";
    C.focus(card.querySelector("h2"));
    if (audio.isEnabled()) call(true);
  }

  const stops = [
    () => bringPianoBack(),
    piano.source().subscribe(heard),
    // Turning the sound off drops whatever was to come next.
    audio.onEnabledChange(() => {
      if (audio.isEnabled() || card.hidden) return;
      state = "idle";
      status.textContent = "";
    }),
  ];
  // A piano plugged in or taken away changes what there is to play on.
  if (ctx.midi) {
    stops.push(ctx.midi.subscribe((e) => {
      if (e.type === "inputs" && piano.onScreen !== onScreen) ctx.router.refresh();
    }));
  }
  piano.point(midis[0]);
  return () => stops.forEach((stop) => stop());
}

const api = { render };

export default api;
