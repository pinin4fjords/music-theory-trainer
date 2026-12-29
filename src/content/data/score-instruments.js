// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/data/score-instruments.js - the parts of a score by the names printed beside
 * their staves, and how each sounds against what is written.
 *
 * Default export: the module's API object.
 *   instrumentsOf(names) -> for each stave { name, label, family, key, interval, player }, or null for a name not known here.
 *        `player` is what it is heard on (audio-sampler.js PLAYERS); `label` adds the key; `interval` is [number, quality, 1 up or -1 down] from the
 *        written note to the sound, or null
 *   playerOf(name) -> what a part so named is heard on, or undefined
 */
import audioSampler from "../../audio-sampler.js";

const STEM = [
  ["Flaut", "flute", "woodwind"], ["Obo", "oboe", "woodwind"], ["Clarinett", "clarinet", "woodwind"],
  ["Fag", "bassoon", "woodwind"], ["Corn", "horn", "brass"], ["Tromb", "trumpet", "brass"],
  ["Timpani", "timpani", "percussion"], ["Violino I", "violin I", "strings"], ["Violino II", "violin II", "strings"],
  ["Violino principale", "solo violin", "strings"], ["Violino principale I", "solo violin I", "strings"], ["Violino principale II", "solo violin II", "strings"],
  ["Flauto I", "flute I", "woodwind"], ["Flauto II", "flute II", "woodwind"], ["Corno Principale", "solo horn", "brass"],
  ["Contrabasso", "double bass", "strings"], ["Continuo", "continuo", "strings"], ["Viola", "viola", "strings"],
  ["Violoncello", "cello", "strings"], ["Cello", "cello", "strings"], ["Violoncello e Basso", "cello and double bass", "strings"],
  ["Bass", "double bass", "strings"], ["Baso", "double bass", "strings"],
  ["Voice", "voice", "voice"], ["Piano RH", "piano right hand", "keyboard"], ["Piano LH", "piano left hand", "keyboard"],
];

// How each instrument built in a key sounds against its part. Horns in B♭ are left out,
// as a score may mean either of two octaves.
const SOUNDS = {
  "clarinet B♭": [2, "major", -1], "clarinet A": [3, "minor", -1],
  "horn G": [4, "perfect", -1], "horn F": [5, "perfect", -1], "horn E": [6, "minor", -1], "horn E♭": [6, "major", -1],
  "horn D": [7, "minor", -1], "horn C": [8, "perfect", -1], "horn A": [3, "minor", -1],
  "trumpet C": null, "trumpet D": [2, "major", 1], "trumpet E♭": [3, "minor", 1], "trumpet F": [4, "perfect", 1],
};
const KEY = { Es: "E♭", B: "B♭" };

// What plays a part: "solo violin I" is a violin, and cellos lead a bass line that others share.
const playerOf = (name = "") => (name === "continuo" ? "cello" : audioSampler.PLAYERS.find((player) => name.includes(player)));

function partNamed(printed) {
  const text = printed.trim().replace(/\.$/, "");
  const entry = STEM.filter(([stem]) => text.startsWith(stem)).sort((a, b) => b[0].length - a[0].length)[0];
  if (!entry) return null;
  const [, name, family] = entry;
  const kind = (/(clarinet|horn|trumpet)$/.exec(name) || [])[1];
  const built = kind && / in ([A-G]s?)/.exec(text);
  const key = built ? KEY[built[1]] || built[1] : null;
  if (kind && !(`${kind} ${key}` in SOUNDS)) return null;
  const interval = name === "double bass" ? [8, "perfect", -1] : (key && SOUNDS[`${kind} ${key}`]) || null;
  return { name, family, key, interval, player: playerOf(name), label: key ? `${name} in ${key}` : name };
}

// Cellos share a bass stave in a score that has none of their own.
function instrumentsOf(names) {
  const found = names.map(partNamed);
  const isShared = !found.some((p) => p && /cello/.test(p.name));
  return found.map((p) => (isShared && p && p.name === "double bass" ? partNamed("Violoncello e Basso") : p));
}

const api = { instrumentsOf, playerOf };

export default api;
