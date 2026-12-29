// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/playable-staff.js - staves that play when they are pressed.
 *
 * The staves and their play button sit side by side, and the button's press
 * area covers both. Inside the button the staves would lose their own
 * descriptions, and all their notes would have to go in the button's name.
 *
 * Default export: the module's API object.
 *   node(ctx, staves, { label, name, bare, play, follow }) -> the staves (HTML from
 *        notation.staffHTML) over a "▶ label" button that calls play(), or plays `follow` without one. They
 *        are coloured while it sounds. `name` is a fuller name for screen
 *        readers, and must contain the label. `bare` shows the staves alone, with
 *        the button invisible over them, where they are there to decorate a page;
 *        it needs a `name`. `follow` lights the notes one by one as they
 *        sound: { sound, beatSec }, as given to audio.events(). Unless `starts` lists
 *        the beat that each note or chord starts on, in the order they are drawn, or null for one not played,
 *        `sound` has one event for each. With `heads`, each event is one
 *        notehead, from the lowest of the first chord up. `marks` selects something else to light,
 *        such as the places on a diagram; its style goes under `.playing .sounded`.
 *   play(audio, host, follow) -> plays and lights the staves in `host`, for a button elsewhere
 *   evenly(notes, beatSec) -> the `follow` for a tune of even notes
 *   together(notes) -> the `follow` for one chord
 *   ends(count, follow) -> `follow` for two notes, lighting the first and last of `count` on the stave
 */
function colourWhilePlaying(audio, node) {
  if (!audio.isPlaying()) return;
  node.classList.add("playing");
  const stops = [];
  const done = () => {
    node.classList.remove("playing");
    stops.forEach((stop) => stop());
  };
  stops.push(audio.onCut(done), audio.onPlayingChange((playing) => { if (!playing) done(); }));
}

function lightInTurn(audio, node, { sound, beatSec, starts = sound.map((event) => event.at), heads = false, marks = heads ? ".staff-sounding .vf-notehead" : ".staff-sounding" }) {
  // Found as each one sounds, since a stave shown a moment ago may not be drawn yet.
  const notes = () => node.querySelectorAll(marks);
  node.querySelectorAll(".sounded").forEach((note) => note.classList.remove("sounded"));
  starts.forEach((at, i) => {
    if (at === null) return;
    audio.after(() => { const note = notes()[i]; if (note) note.classList.add("sounded"); }, at * beatSec * 1000);
  });
}

function play(audio, host, follow, start = () => audio.events(follow.sound, follow.beatSec)) {
  start();
  if (follow) lightInTurn(audio, host, follow);
  colourWhilePlaying(audio, host);
}

/** The `follow` for one chord. */
const together = (notes) => ({ sound: [{ at: 0, beats: 1.1, notes, isChord: true }], beatSec: 1 });
/** The `follow` for a tune of even notes. */
const evenly = (notes, beatSec = 0.42) => ({ sound: notes.map((note, i) => ({ at: i, beats: 1, notes: [note] })), beatSec });
/** `follow` for two notes, lighting the first and last of `count` on the stave. */
const ends = (count, follow) => ({ ...follow, starts: Array.from({ length: count }, (_, i) => (i === 0 ? 0 : i === count - 1 ? follow.sound.at(-1).at : null)) });

function node({ C, audio }, staves, { label = "Hear it", name = "", bare = false, follow = null, play: start = undefined }) {
  const wrap = C.el(`<div class="playable-staff"><div class="staff-wrap">${staves}</div></div>`);
  const button = C.playButton(label, () => play(audio, wrap, follow, start));
  if (name) button.setAttribute("aria-label", name);
  if (follow) wrap.classList.add("follows");
  if (bare) {
    wrap.classList.add("bare");
    button.textContent = "";
  }
  wrap.appendChild(button);
  return wrap;
}

const api = { node, play, evenly, together, ends };

export default api;
