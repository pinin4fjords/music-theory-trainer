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
import helpers from "../../content/aural/helpers.js";
import extractView from "../quiz/extract-view.js";
import leadIn from "../quiz/lead-in.js";
import pianoCapture from "../quiz/piano-capture.js";

const { keyModeLabel } = helpers;
const NEXT_ROUND_MS = 1100;
// How far into the last note a player may come in.
const EARLY_MS = 200;
const SEMIBREVE = { duration: "w" };

// The seed that orders the phrases and the place reached, kept while the app
// is open so that coming back brings a new phrase.
let turn = null;

const pretty = (note) => M.prettyAccidentals(M.spelledName(note));
const count = (n) => `${n} ${n === 1 ? "note" : "notes"}`;

function nextPhrase(ctx) {
  if (!turn) turn = { seed: ctx.rng.create(ctx.seed).seed, at: 0 };
  const { grade } = ctx.store.settings();
  const order = rngApi.create(turn.seed).shuffle(phrases.pieces(grade));
  return order.length ? phrases.build(grade, order[turn.at++ % order.length]) : null;
}

// What was played, named as the phrase's key would write it.
function missText(phrase, place, midi) {
  const { midi: wanted, note } = phrase.notes[place];
  const sameName = (midi - wanted) % 12 === 0;
  const played = sameName ? pretty(note) : pretty(M.midiToSpelled(midi, M.keyUsesFlats(phrase.key, phrase.mode)));
  return sameName ? `You played ${played} in a different octave.` : `You played ${played}. The tune goes to ${pretty(note)} there.`;
}

function render(view, ctx) {
  const { C, audio, notation: N } = ctx;
  const phrase = nextPhrase(ctx);
  if (!phrase) {
    view.appendChild(C.el(`<div class="card"><p>The tunes could not be loaded. Check your connection, then reload the page.</p></div>`));
    return;
  }
  const midiPiano = pianoCapture.connectedPiano(ctx);
  const midis = phrase.notes.map((n) => n.midi);
  const start = pretty(phrase.notes[0].note);
  const lead = { chord: phrase.chord, note: midis[0] };
  let game = echoGame.create(midis);
  let listening = false;

  view.appendChild(C.el(`<p class="muted">Hear the start of a real tune and play it back. Each time you get it right, it grows by a note. Any speed is fine: only the pitches count.</p>`));

  const card = view.appendChild(C.el(`<div class="card"><h2 class="card-title" tabindex="-1">Your turn</h2>
    <p>The tune is in <b>${M.prettyAccidentals(keyModeLabel(phrase))}</b> and starts on <b>${start}</b>. You hear the key chord and that note first.${midiPiano ? "" : " Its key is marked below."}</p>
    <p class="echo-status" role="status"></p><div class="explainer-controls"></div></div>`));
  const status = card.querySelector(".echo-status");
  const hear = C.playButton("Start", () => call(game.length() === 2));
  card.querySelector(".explainer-controls").appendChild(hear);
  const piano = pianoCapture.pianoInput(ctx, C, pianoCapture.keyboardRange(midis));
  card.appendChild(piano.host);

  const reveal = view.appendChild(C.el(`<div class="card echo-reveal" hidden><h2 class="card-title" tabindex="-1"></h2><p class="echo-miss"></p>
    <div class="staff-wrap">${N.staffHTML({ clef: "treble", keySignature: M.keySignature(phrase.key, phrase.mode), notes: phrase.notes.map(({ note }) => ({ ...note, ...SEMIBREVE })) })}</div>
    <div class="explainer-controls"></div></div>`));
  reveal.querySelector(".explainer-controls").append(
    C.playButton("Hear the whole phrase", () => audio.events(sound(phrase.notes.length, 0), 1)),
    C.button("Try it again", again),
    C.button("Another tune", () => ctx.router.refresh(), { className: "ghost" }),
  );
  extractView.addCredit(C, reveal, { extract: phrase });

  // The first `n` notes as audio events timed in seconds, from `from`.
  function sound(n, from) {
    return phrase.notes.slice(0, n).map((e) => ({ at: from + e.at * phrase.beatSec, beats: e.beats * phrase.beatSec, notes: [e.midi] }));
  }

  // Plays the round, then opens the ear.
  function call(withLead) {
    const intro = withLead ? leadIn.schedule(lead) : { list: [], ms: 0 };
    const notes = sound(game.length(), intro.ms / 1000);
    listening = false;
    game.begin();
    hear.innerHTML = "▶ Hear it again";
    status.textContent = `Listen: ${count(game.length())}.`;
    audio.events([...intro.list, ...notes], 1);
    audio.after(() => {
      listening = true;
      status.textContent = `Now play all ${count(game.length())}, from ${start}.`;
    }, notes[notes.length - 1].at * 1000 + EARLY_MS);
  }

  function heard(e) {
    if (e.type !== "noteon" || !listening) return;
    const place = game.place();
    const result = game.play(e.midi);
    if (result === "on") {
      status.textContent = `${game.place()} of ${game.length()}`;
      return;
    }
    listening = false;
    if (result === "round") {
      status.textContent = "That's it. One more note this time.";
      audio.after(() => call(false), NEXT_ROUND_MS);
    } else {
      finish(result === "won" ? "" : missText(phrase, place, e.midi));
    }
  }

  function finish(miss) {
    const kept = miss ? game.length() - 1 : game.length();
    card.hidden = true;
    reveal.hidden = false;
    reveal.querySelector("h2").textContent = !miss ? `All ${count(kept)}, by ear`
      : kept > 1 ? `You played back ${count(kept)}` : "Here is the tune";
    reveal.querySelector(".echo-miss").textContent = miss;
    C.focus(reveal.querySelector("h2"));
  }

  function again() {
    game = echoGame.create(midis);
    reveal.hidden = true;
    card.hidden = false;
    C.focus(card.querySelector("h2"));
    if (audio.isEnabled()) call(true);
  }

  const stop = piano.source().subscribe(heard);
  piano.point(midis[0]);
  return stop;
}

const api = { render };

export default api;
