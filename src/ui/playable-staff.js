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
 *        sound: { sound, beatSec }, as given to audio.events(), with one event for each
 *        note or chord of the staves, in the order they are drawn.
 *   evenly(notes, beatSec) -> the `follow` for a tune of even notes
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

function lightInTurn(audio, node, { sound, beatSec }) {
  // Found as each one sounds, since a stave shown a moment ago may not be drawn yet.
  const notes = () => node.querySelectorAll(".staff-sounding");
  notes().forEach((note) => note.classList.remove("sounded"));
  sound.forEach((event, i) => {
    audio.after(() => { const note = notes()[i]; if (note) note.classList.add("sounded"); }, event.at * beatSec * 1000);
  });
}

/** The `follow` for a tune of even notes. */
const evenly = (notes, beatSec = 0.42) => ({ sound: notes.map((note, i) => ({ at: i, beats: 1, notes: [note] })), beatSec });

function node({ C, audio }, staves, { label = "Hear it", name = "", bare = false, follow = null, play = () => audio.events(follow.sound, follow.beatSec) }) {
  const wrap = C.el(`<div class="playable-staff"><div class="staff-wrap">${staves}</div></div>`);
  const button = C.playButton(label, () => {
    play();
    if (follow) lightInTurn(audio, wrap, follow);
    colourWhilePlaying(audio, wrap);
  });
  if (name) button.setAttribute("aria-label", name);
  if (follow) wrap.classList.add("follows");
  if (bare) {
    wrap.classList.add("bare");
    button.textContent = "";
  }
  wrap.appendChild(button);
  return wrap;
}

const api = { node, evenly };

export default api;
