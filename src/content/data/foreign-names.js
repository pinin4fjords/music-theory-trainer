// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/data/foreign-names.js - what scores in Italian, French and German call the
 * instruments and the notes.
 *
 * INSTRUMENT_NAMES has the grade each instrument is first asked at in `lvl`; its names
 * are the usual ones, with any other in `also`. NOTE_NAMES has the German, French and
 * Italian name of each note, spelled as M.parseSpelled reads it.
 *
 * Default export: { INSTRUMENT_NAMES, NOTE_NAMES, LANGUAGES }.
 */
const LANGUAGES = ["Italian", "French", "German"];

const named = (lvl) => ([name, family, Italian, French, German, also]) => ({ name, family, lvl, Italian, French, German, also });

const INSTRUMENT_NAMES = [
  ...[
    ["violin", "strings", "violino", "violon", "Violine", "A German score may also say <i>Geige</i>."],
    ["viola", "strings", "viola", "alto", "Bratsche", "French <i>alto</i> is the viola here, not a voice."],
    ["cello", "strings", "violoncello", "violoncelle", "Violoncello"],
    ["double bass", "strings", "contrabbasso", "contrebasse", "Kontrabass"],
    ["harp", "strings", "arpa", "harpe", "Harfe"],
    ["flute", "woodwind", "flauto", "flûte", "Flöte"],
    ["oboe", "woodwind", "oboe", "hautbois", "Oboe"],
    ["clarinet", "woodwind", "clarinetto", "clarinette", "Klarinette"],
    ["bassoon", "woodwind", "fagotto", "basson", "Fagott"],
    ["horn", "brass", "corno", "cor", "Horn"],
    ["trumpet", "brass", "tromba", "trompette", "Trompete", "Don't confuse <i>tromba</i> with <i>trombone</i>."],
    ["trombone", "brass", "trombone", "trombone", "Posaune"],
    ["timpani", "percussion", "timpani", "timbales", "Pauken"],
    ["cymbals", "percussion", "piatti", "cymbales", "Becken"],
    ["bass drum", "percussion", "gran cassa", "grosse caisse", "grosse Trommel"],
    ["side drum", "percussion", "tamburo", "tambour", "kleine Trommel", "A French score may also say <i>caisse claire</i>."],
  ].map(named(6)),
  ...[
    ["piccolo", "woodwind", "ottavino", "petite flûte", "kleine Flöte", "An Italian score may also say <i>flauto piccolo</i>: <i>piccolo</i> only means 'small'."],
    ["cor anglais", "woodwind", "corno inglese", "cor anglais", "Englischhorn"],
    ["double bassoon", "woodwind", "contrafagotto", "contrebasson", "Kontrafagott"],
    ["triangle", "percussion", "triangolo", "triangle", "Triangel"],
    ["tambourine", "percussion", "tamburello", "tambour de basque", "Schellentrommel", "<i>Tambour de basque</i> is a tambourine; <i>tambour</i> alone is a side drum."],
    ["castanets", "percussion", "castagnette", "castagnettes", "Kastagnetten"],
    ["glockenspiel", "percussion", "campanelli", "jeu de timbres", "Glockenspiel"],
    ["tubular bells", "percussion", "campane", "cloches", "Glocken"],
    ["xylophone", "percussion", "xilofono", "xylophone", "Xylophon"],
    ["harpsichord", "keyboard", "cembalo", "clavecin", "Cembalo", "<i>Cembalo</i> is short for <i>clavicembalo</i>. It is not a cymbal."],
    ["organ", "keyboard", "organo", "orgue", "Orgel"],
    ["piano", "keyboard", "pianoforte", "piano", "Klavier"],
  ].map(named(7)),
  ...[
    ["bass clarinet", "woodwind", "clarinetto basso", "clarinette basse", "Bassklarinette"],
  ].map(named(8)),
];

const SYLLABLE = { C: "do", D: "re", E: "mi", F: "fa", G: "sol", A: "la", B: "si" };
const LATIN_SIGN = { Italian: { "": "", "#": " diesis", b: " bemolle" }, French: { "": "", "#": " dièse", b: " bémol" } };
const GERMAN = { C: "C", D: "D", E: "E", F: "F", G: "G", A: "A", B: "H", "C#": "Cis", "D#": "Dis", "F#": "Fis", "G#": "Gis", "A#": "Ais",
  Db: "Des", Eb: "Es", Gb: "Ges", Ab: "As", Bb: "B", Cb: "Ces" };
const latin = (note, language) => {
  const syllable = language === "French" && note[0] === "D" ? "ré" : SYLLABLE[note[0]];
  return syllable + LATIN_SIGN[language][note.slice(1)];
};
const NOTE_NAMES = Object.entries(GERMAN).map(([note, German]) => ({ note, German, French: latin(note, "French"), Italian: latin(note, "Italian") }));

const api = { INSTRUMENT_NAMES, NOTE_NAMES, LANGUAGES };

export default api;
