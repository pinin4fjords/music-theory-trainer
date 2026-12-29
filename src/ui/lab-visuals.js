// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/lab-visuals.js - responsive diagrams for the shared music labs.
 *
 * Each renderer consumes a numeric descriptor produced by labs.js. The SVGs
 * therefore show the same values used by the result text and audio controls.
 *
 * Default export: the module's API object.
 */

import music from "../music.js";
import shorthand from "../content/example-shorthand.js";
import notation from "../notation.js";

const round = (value, places) => {
  const scale = Math.pow(10, places == null ? 1 : places);
  return Math.round(value * scale) / scale;
};

function render(host, visual) {
  host.innerHTML = "";
  delete host.dataset.visualKind;
  if (!visual || !renderers[visual.kind]) return;
  host.dataset.visualKind = visual.kind;
  host.innerHTML = renderers[visual.kind](visual);
}

const stavesFor = (names) => `<div class="staff-wrap">${notation.staffHTML(shorthand.acrossStaves(shorthand.line(names.join(" "))))}</div>`;

// Every key is drawn as wide as the next, so that equal distances are equal intervals.
const RULER = { from: 45, to: 81, x: 21, width: 14 };
const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);
function pitchRatio({ notes, midis, cents }) {
  const middle = (midi) => round(RULER.x + (midi - RULER.from + 0.5) * RULER.width);
  const keys = [];
  for (let midi = RULER.from; midi <= RULER.to; midi++) {
    keys.push(`<rect class="lab-ruler-key${BLACK_KEYS.has(midi % 12) ? " is-black" : ""}" x="${round(middle(midi) - RULER.width / 2)}" y="44" width="${RULER.width}" height="44"/>`);
  }
  const [low, high] = midis.map(middle);
  const names = shorthand.line(notes.join(" ")).map((note) => music.prettyName(note));
  return `${stavesFor(notes)}
    <svg class="lab-diagram lab-pitch-ruler" viewBox="0 0 560 116" role="img" aria-label="${names[0]} to ${names[1]} on a row of piano keys, ${cents} cents apart.">
      ${keys.join("")}
      <line class="lab-pitch-span" x1="${low}" y1="32" x2="${high}" y2="32"/>
      <line class="lab-pitch-span" x1="${low}" y1="32" x2="${low}" y2="88"/>
      <line class="lab-pitch-span" x1="${high}" y1="32" x2="${high}" y2="88"/>
      <text class="lab-pitch-cents" x="${round((low + high) / 2)}" y="20" text-anchor="middle">${cents} cents</text>
      <text class="lab-visual-value" x="${low}" y="108" text-anchor="middle">${names[0]}</text>
      ${high - low > 20 ? `<text class="lab-visual-value" x="${high}" y="108" text-anchor="middle">${names[1]}</text>` : ""}
    </svg>
    <p class="lab-visual-caption">Each piano key, black or white, is 100 cents wide.</p>`;
}

function beating(visual) {
  const wave = [], top = [], bottom = [];
  const visibleCarrier = 18;
  for (let i = 0; i <= 240; i++) {
    const t = i / 240;
    const x = 28 + t * 504;
    const signedEnvelope = Math.cos(Math.PI * visual.beats * t);
    const envelope = Math.abs(signedEnvelope) * 29;
    const y = 99 - signedEnvelope * Math.sin(2 * Math.PI * visibleCarrier * t) * 29;
    wave.push(`${i ? "L" : "M"}${round(x)} ${round(y)}`);
    top.push(`${i ? "L" : "M"}${round(x)} ${round(99 - envelope)}`);
    bottom.push(`${i ? "L" : "M"}${round(x)} ${round(99 + envelope)}`);
  }
  const label = `A loudness wave with ${round(visual.beats, 1)} ${visual.beats === 1 ? "beat" : "beats"} in one second.`;
  return `<div class="staff-wrap">${notation.staffHTML({ clef: "treble", notes: shorthand.line(`${visual.note}:w`) })}</div>
    <svg class="lab-diagram lab-beat-diagram" viewBox="0 62 560 88" role="img" aria-label="${label}">
      <line class="lab-beat-axis" x1="28" y1="99" x2="532" y2="99"/>
      <path class="lab-beat-envelope" d="${top.join(" ")}"/>
      <path class="lab-beat-envelope" d="${bottom.join(" ")}"/>
      <path class="lab-beat-sum" d="${wave.join(" ")}"/>
      <text class="lab-visual-small" x="280" y="144" text-anchor="middle">one second of the sound: ${round(visual.beats, 1)} ${visual.beats === 1 ? "beat" : "beats"}</text>
    </svg>`;
}

function spectrum({ notes, fundamental, partialNumbers, level }) {
  const names = shorthand.line(notes.join(" ")).map((note) => music.prettyName(note));
  const active = new Set(partialNumbers);
  const bars = [];
  for (let n = 1; n <= 6; n++) {
    const x = 60 + (n - 1) * 82;
    const height = round(90 * level(n));
    bars.push(`<rect class="${active.has(n) ? "lab-spectrum-bar" : "lab-spectrum-implied"}" x="${x}" y="${round(108 - height)}" width="24" height="${height}" rx="3"/>
        <text class="lab-visual-value" x="${x + 12}" y="128" text-anchor="middle">${n}: ${names[n - 1]}</text>
        <text class="lab-visual-small" x="${x + 12}" y="146" text-anchor="middle">${fundamental * n} Hz</text>`);
  }
  return `${stavesFor([`${partialNumbers.map((n) => notes[n - 1]).join("+")}:w`])}
    <svg class="lab-diagram lab-spectrum" viewBox="0 0 560 154" role="img" aria-label="How loud each harmonic is. Harmonics ${partialNumbers.join(", ")} are sounding, each softer than the one below it.">
      <line class="lab-spectrum-axis" x1="34" y1="108" x2="534" y2="108"/>
      ${bars.join("")}
    </svg>
    <p class="lab-visual-caption">The stave shows the notes that are sounding. Taller bars are louder.${partialNumbers.length < 6 ? " Dashed ones are silent." : ""}</p>`;
}

// The part that sounds runs from the finger to the bridge, as on a violin or guitar.
function string({ notes, share, label }) {
  const x0 = 34, x1 = 526;
  const stop = round(x1 - (x1 - x0) * share);
  const middle = round((stop + x1) / 2);
  return `${stavesFor(notes)}
    <svg class="lab-diagram lab-string" viewBox="0 0 560 126" role="img" aria-label="${label}">
      <rect class="lab-string-box" x="20" y="57" width="520" height="52" rx="9"/>
      <circle class="lab-string-peg" cx="${x0}" cy="43" r="4.5"/>
      <circle class="lab-string-peg" cx="${x1}" cy="43" r="4.5"/>
      <path class="lab-string-wave lab-string-wave-echo" d="M ${stop} 43 Q ${middle} 61 ${x1} 43"/>
      <path class="lab-string-wave" d="M ${stop} 43 Q ${middle} 25 ${x1} 43"/>
      ${share < 1 ? `<line class="lab-string-muted" x1="${x0}" y1="43" x2="${stop}" y2="43"/>
        <circle class="lab-string-stop" cx="${stop}" cy="36" r="8"/>
        <text x="${stop}" y="20" text-anchor="middle">finger</text>` : ""}
      <text x="${x0}" y="121" text-anchor="start">far end</text>
      <text x="${x1}" y="121" text-anchor="end">bridge</text>
    </svg>
    <p class="lab-visual-caption">${label}</p>`;
}

// Two staves in time with each other, the learner's own line in full colour.
const LOWEST_TREBLE = 60;
function lines(visual) {
  return visual.lines.map(({ name, notes, softer, yours }) => `<div class="lab-line${yours ? " is-yours" : ""}">
      <p class="lab-line-name">${yours ? `<b>Your line</b> (${name})` : `The other line (${name}${softer ? ", softer" : ""})`}</p>
      <div class="staff-wrap">${notation.staffHTML({ clef: Math.min(...notes) < LOWEST_TREBLE ? "bass" : "treble", notes: notes.map((n) => music.midiToSpelled(n)) })}</div>
    </div>`).join("");
}

// Chords as a piano system, from the bass up, with the notes to notice picked out.
function chords(visual) {
  const VALUES = { 1: "q", 2: "h" };
  const split = visual.chords[0].length / 2;
  const { bracket, marked } = visual;
  const isMarked = (name, i) => marked.some(([chord, note]) => chord === i && note === name);
  const stave = (clef, from, to) => ({
    clef,
    ...(bracket && bracket.clef === clef && { brackets: [[marked[0][0], marked.at(-1)[0], bracket.label]] }),
    notes: visual.chords.map((parts, i) => parts.slice(from, to).map((name) => ({
      ...shorthand.line(`${name}:${VALUES[visual.beats[i]]}`)[0], picked: isMarked(name, i),
    }))),
  });
  return `<div class="staff-wrap">${notation.staffHTML({ brace: true, staves: [stave("treble", split, split * 2), stave("bass", 0, split)] })}</div>`;
}

const renderers = {
  chords,
  lines,
  "pitch-ratio": pitchRatio,
  beats: beating,
  spectrum,
  string,
};

const api = { render };

export default api;
