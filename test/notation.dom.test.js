// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const { content, session, rng, validate, music: M, notation: N } = globalThis.MTT;
const sp = M.spelled;
const timed = (letter, accidental, octave, extra) => Object.assign(sp(letter, accidental, octave), extra);

function draw(spec) {
  const host = document.createElement("div");
  const layout = N.render(host, spec);
  return { host, layout, count: (sel) => host.querySelectorAll(sel).length };
}

// x of each drawn notehead glyph, in the order the column lists its notes.
function headXs(layout, col = 0) {
  return layout.heads[col].map((h) => Number(h.querySelector("text").getAttribute("x")));
}

describe("notation - placeholder", () => {
  const spec = { clef: "treble", notes: [sp("C", 0, 4), sp("E", 0, 4)] };

  it("is a labelled image carrying its spec, recognised as notation", () => {
    const html = N.staffHTML(spec);
    expect(html).toMatch(/^<div class="staff" role="img" aria-label="Treble clef\. Notes: C4, E4\."/);
    expect(validate.hasStaff(html)).toBe(true);
    const el = document.createElement("div");
    el.innerHTML = html;
    expect(JSON.parse(el.firstChild.getAttribute("data-staff"))).toEqual(spec);
  });

  it("escapes a label so it cannot break out of the attribute", () => {
    expect(N.staffHTML(Object.assign({ label: 'a "quoted" <b>label</b>' }, spec)))
      .toMatch(/aria-label="a &quot;quoted&quot; &lt;b&gt;label&lt;\/b&gt;"/);
  });

  it("reads as its label in plain text, beside the text around it", () => {
    const html = `<b>Pick</b> ${N.staffHTML(Object.assign({ label: 'a "quoted" <b>bar</b>' }, spec))}or this`;
    expect(N.plainText(html)).toBe('Pick a "quoted" <b>bar</b> or this');
    expect(N.isStaffHTML(html)).toBe(true);
    expect(N.isStaffHTML("<b>Pick</b>")).toBe(false);
  });

  it("hydrate draws each placeholder once", async () => {
    const host = document.createElement("div");
    host.innerHTML = N.staffHTML(spec) + N.staffHTML(spec);
    await N.hydrate(host);
    const first = host.querySelector("svg");
    expect(host.querySelectorAll(".staff[data-rendered] svg").length).toBe(2);
    await N.hydrate(host);
    expect(host.querySelector("svg")).toBe(first);
    expect(host.querySelectorAll("svg").length).toBe(2);
  });

  it("autoHydrate draws staves inserted later", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const obs = N.autoHydrate(root);
    root.innerHTML = `<p>${N.staffHTML(spec)}</p>`;
    await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelector(".staff svg")).toBeTruthy();
    obs.disconnect();
    root.remove();
  });

  it("staff() returns a drawn placeholder element", () => {
    const el = N.staff(spec);
    expect(el.classList.contains("staff")).toBe(true);
    expect(el.querySelector("svg")).toBeTruthy();
  });

  it("is not loaded by index.html: VexFlow arrives only through hydrate", () => {
    const html = readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    expect(html).not.toMatch(/vexflow/i);
  });
});

describe("notation - describe", () => {
  it("is unchanged for a plain pitch spec", () => {
    expect(N.describe({ clef: "treble", keySignature: M.keySignature("D", "major"), notes: [sp("D", 0, 4), [sp("F", 1, 4), sp("A", 0, 4)]] }))
      .toBe("Treble clef, key signature 2 sharps. Notes: D4, F sharp 4 and A4.");
  });

  it("states time signature, durations, rests, ties, bar lines and beams", () => {
    const spec = {
      clef: "treble", timeSignature: "3/4", barlines: [2], beams: [[0, 1]],
      notes: [timed("E", 0, 4, { duration: "8" }), timed("F", 0, 4, { duration: "8" }), { rest: true, duration: "h" },
        timed("G", 0, 4, { duration: "h", dots: 1, tieToNext: true }), timed("G", 0, 4, { duration: "q" }), { gap: true, duration: "h" }],
    };
    expect(N.describe(spec)).toBe("Treble clef, time signature 3/4. Notes: E4 quaver, F4 quaver, minim rest, bar line, "
      + "G4 dotted minim tied to the next, G4 crotchet, a gap. Beamed groups: notes 1-2.");
  });

  it("names both staves, both voices and the figures of a grand staff", () => {
    const text = N.describe({ brace: true, staves: [
      { clef: "treble", voices: [[sp("E", 0, 5)], [sp("G", 0, 4)]] },
      { clef: "bass", voices: [[sp("C", 0, 4)], [sp("C", 0, 3)]], figures: [["6", "4"]] },
    ] });
    expect(text).toBe("Grand staff. Upper stave: Treble clef. Upper voice: E5. Lower voice: G4. "
      + "Lower stave: Bass clef. Upper voice: C4. Lower voice: C3 (figures 6 4).");
  });
});

describe("notation - irregular tuplets", () => {
  const quintuplet = {
    clef: "treble", timeSignature: "2/4", tuplets: [[0, 4, 4]], beams: [[0, 4]],
    notes: [..."CDEFG"].map((l) => timed(l, 0, 4, { duration: "16" })).concat([{ gap: true, duration: "q" }]),
  };

  it("names the tuplet in the text alternative", () => {
    expect(N.describe(quintuplet)).toContain("C4 semiquaver (quintuplet)");
  });

  it("draws a quintuplet in the time of four semiquavers", () => {
    const { count } = draw(quintuplet);
    expect(count(".vf-tuplet")).toBe(1);
    expect(count(".vf-stavenote")).toBe(5);
  });
});

// How many lines below the top one each stave's clef is drawn.
function clefLines(host) {
  const staves = [...host.querySelectorAll(".vf-stave")];
  return [...host.querySelectorAll(".vf-clef text")].map((clef, i) => {
    const [top, next] = [...staves[i].querySelectorAll("path")].map((line) => Number(line.getAttribute("d").match(/^M\S+ (\S+?)L/)[1]));
    return Math.round((Number(clef.getAttribute("y")) - top) / (next - top) * 5) / 5;
  });
}

describe("notation - clefs", () => {
  it.each([["treble", 3], ["bass", 1], ["alto", 2], ["tenor", 1]])("draws the %s clef on its own line, whatever is around it", (clef, line) => {
    const middle = M.fromDiatonic(N.middleLine(clef));
    const high = { ...middle, octave: middle.octave + 2 };
    const reach = { minMidi: M.spelledToMidi(middle) - 20, maxMidi: M.spelledToMidi(high) };
    const specs = [{ clef, notes: [middle] }, { clef, notes: [high] }, { clef, notes: [middle], reach },
      { clef, keySignature: M.keySignature("Db", "major"), timeSignature: "4/4", notes: [middle] }];
    for (const spec of [...specs, { staves: specs }]) {
      expect(clefLines(draw(spec).host)).toEqual((spec.staves || [spec]).map(() => line));
    }
  });
});

describe("notation - drawing", () => {
  it("puts the two notes of a second on opposite sides of the stem", () => {
    const { layout } = draw({ clef: "treble", notes: [[sp("B", 0, 3), sp("D", 0, 4), sp("F", 0, 4), sp("G", 0, 4)]] });
    const [b, d, f, g] = headXs(layout);
    expect(b).toBe(d);
    expect(f).toBe(b);
    expect(g).not.toBe(f);
  });

  it("staggers the accidentals of a chord so they do not overprint", () => {
    const { layout } = draw({ clef: "treble", accidentals: "all", notes: [[sp("A", -1, 4), sp("B", -1, 4), sp("D", 0, 5), sp("F", 0, 5)]] });
    const accX = layout.heads[0].slice(0, 2).map((h) => Math.min(...[...h.querySelectorAll("text")].map((t) => Number(t.getAttribute("x")))));
    expect(accX[0]).not.toBe(accX[1]);
  });

  it("draws a time signature, beams, dots, rests and a gap", () => {
    const { count } = draw({
      clef: "treble", timeSignature: "4/4", beams: [[0, 1]],
      notes: [timed("E", 0, 4, { duration: "8" }), timed("F", 0, 4, { duration: "8" }), timed("G", 0, 4, { duration: "q", dots: 1 }),
        { rest: true, duration: "8" }, { gap: true, duration: "q" }],
    });
    expect(count(".vf-timesignature")).toBe(1);
    expect(count(".vf-beam")).toBe(1);
    expect(count(".vf-stavenote")).toBe(4);
  });

  // 1 for a stem drawn down from its note, -1 for up.
  const stemsOf = (host) => [...host.querySelectorAll(".vf-stem path")].map((p) => {
    const [, y1, , y2] = p.getAttribute("d").match(/-?[\d.]+/g).map(Number);
    return Math.sign(y2 - y1);
  });

  it.each([
    ["C5 C5 C5 G4", "treble", "up"], // more notes above, the furthest below
    ["A4 A4 A4 D5", "treble", "down"],
    ["F2 F3 A3", "bass", "up"],
    ["C5 B4 A4 G4", "treble", "up"],
    ["A4 C5 C5", "treble", "down"], // equally far, more above
    ["A4 A4 C5", "treble", "up"],
    ["A4 C5", "treble", "down"],
    ["A4 B4 B4", "treble", "up"],
    ["D4 D4 C5", "alto", "down"],
  ])("follows the beamed note furthest from the middle line: %s in the %s clef goes %s", (names, clef, way) => {
    const notes = names.split(" ").map((name) => timed(name[0], 0, Number(name[1]), { duration: "8" }));
    expect(N.stemWay(notes.map((n) => [n]), clef)).toBe(way);
    const { host } = draw({ clef, beams: [[0, notes.length - 1]], notes });
    expect(stemsOf(host)).toEqual(notes.map(() => (way === "up" ? -1 : 1)));
  });

  it("draws a stem the way the spec asks, wrong or not, and says so", () => {
    const notes = [timed("E", 0, 4, { duration: "q", stem: "down" }), timed("F", 0, 5, { duration: "8", stem: "up" }), timed("F", 0, 5, { duration: "8", stem: "up" })];
    const spec = { clef: "treble", beams: [[1, 2]], notes };
    expect(stemsOf(draw(spec).host)).toEqual([1, -1, -1]);
    expect(N.describe(spec)).toContain("E4 crotchet with its stem down, F5 quaver with its stem up");
  });

  it("keeps a staccato on the notehead side of a stem the beam has turned", () => {
    const semi = (letter, octave, extra) => timed(letter, 0, octave, Object.assign({ duration: "16" }, extra));
    const { host } = draw({
      clef: "treble", timeSignature: "2/4", beams: [[0, 3]],
      notes: [semi("C", 5, { articulation: "staccato" }), semi("B", 4), semi("A", 4), semi("G", 4)],
    });
    const [head, dot] = [...host.querySelectorAll(".vf-stavenote")[0].querySelectorAll("text")].map((t) => Number(t.getAttribute("y")));
    expect(dot).toBeGreaterThan(head);
  });

  it("draws ties, tuplets and bar lines", () => {
    const { count } = draw({
      clef: "treble", timeSignature: "2/4", tuplets: [[0, 2]], beams: [[0, 2]], barlines: [3],
      notes: [timed("C", 0, 5, { duration: "8" }), timed("D", 0, 5, { duration: "8" }), timed("E", 0, 5, { duration: "8" }),
        timed("F", 0, 5, { duration: "q", tieToNext: true }), timed("F", 0, 5, { duration: "h" })],
    });
    expect(count(".vf-tuplet")).toBe(1);
    expect(count(".vf-stavetie")).toBe(1);
    expect(count(".vf-stavebarline")).toBe(3);
  });

  it("draws a braced grand staff with two voices per stave and figures under the bass", () => {
    const { count, host } = draw({ brace: true, staves: [
      { clef: "treble", timeSignature: "4/4", voices: [[sp("E", 0, 5), sp("D", 0, 5)], [sp("G", 0, 4), sp("A", 0, 4)]] },
      { clef: "bass", timeSignature: "4/4", voices: [[sp("C", 0, 4), sp("C", 0, 4)], [sp("C", 0, 3), sp("F", 0, 3)]], figures: [[], ["6", "5"]] },
    ] });
    expect(count(".vf-stave")).toBe(2);
    expect(count(".vf-stavenote")).toBe(8);
    expect(count(".vf-stem")).toBe(8);
    expect(count(".vf-annotation")).toBe(2);
    expect(host.querySelectorAll(".vf-stave")[1].innerHTML).not.toBe("");
  });

  it("draws in the surrounding text colour, never a fixed ink", () => {
    const { host } = draw({ clef: "treble", notes: [sp("A", 0, 3), sp("C", 0, 6)] });
    expect(host.innerHTML).not.toMatch(/(fill|stroke)="(black|#444)"/);
  });
});

const topics = session.quizableTopics(content).concat((content.auralGrades || []).flatMap((ag) =>
  ag.topics.filter((t) => typeof t.questions === "function")));

// Every placeholder a question can carry: prompt, explanation, choices, and the
// sight-singing notation drawn by the quiz view.
function staffSpecs(q) {
  const html = [q.prompt, q.explanation, ...(q.choices || [])].filter(Boolean).join("");
  const host = document.createElement("div");
  host.innerHTML = html;
  const specs = [...host.querySelectorAll(".staff[data-staff]")].map((el) => JSON.parse(el.getAttribute("data-staff")));
  const reading = q.micTask && q.micTask.reading;
  if (reading) reading.written.clefs.forEach((clef) => { reading.clef = clef; specs.push(reading.staff()); });
  return specs;
}

describe("notation - every generated staff draws", () => {
  it.each(topics.map((t) => [t.id, t]))("%s", (id, topic) => {
    const r = rng.create("draw-" + id);
    for (let i = 0; i < 25; i++) {
      for (const spec of staffSpecs(topic.questions(r))) {
        const host = document.createElement("div");
        try {
          N.render(host, spec);
        } catch (err) {
          throw new Error(`${id} #${i}: ${err.message}\n${JSON.stringify(spec)}`);
        }
        expect(host.querySelector("svg .vf-stave"), id).toBeTruthy();
      }
    }
  });
});

describe("notation - signs in an orchestral part", () => {
  const minim = (letter, octave, extra) => timed(letter, 0, octave, { duration: "h", ...extra });

  it("draws and describes stem strokes, harmonics, fingerings and glissandi", () => {
    const spec = {
      clef: "treble", glissandi: [[2, 3]],
      notes: [minim("A", 4, { tremolo: 3 }), minim("B", 4, { articulation: "harmonic" }), minim("E", 5, { fingering: 0 }), minim("A", 5)],
    };
    const plainNotes = spec.notes.map(({ letter, accidental, octave, duration }) => ({ letter, accidental, octave, duration }));
    const drawnIn = (s) => draw(s).host.innerHTML.length;
    const bare = drawnIn({ clef: "treble", notes: plainNotes });
    spec.notes.forEach((n, i) => { if (i < 3) expect(drawnIn({ clef: "treble", notes: plainNotes.map((p, j) => (j === i ? n : p)) })).toBeGreaterThan(bare); });
    expect(drawnIn({ clef: "treble", notes: plainNotes, glissandi: spec.glissandi })).toBeGreaterThan(bare);
    const text = N.describe(spec);
    expect(text).toContain("three strokes through its stem");
    expect(text).toMatch(/line/);
    expect(text).not.toMatch(/tremolo|glissando|harmonic|open string/i);
  });

  it("puts a printed accidental above or below an ornament sign, in words too", () => {
    const text = (ornamentSigns) => N.describe({ clef: "treble", notes: [timed("B", 0, 4, { duration: "q", ornament: "turn", ornamentSigns })] });
    expect(text({ above: -1 })).toMatch(/flat sign above/);
    expect(text({ below: 1 })).toMatch(/sharp sign below/);
    expect(draw({ clef: "treble", notes: [timed("B", 0, 4, { duration: "q", ornament: "turn", ornamentSigns: { below: 1 } })] }).count(".vf-ornament")).toBe(1);
  });
});

describe("notation - ornaments, grace notes, marks and bar accidentals", () => {
  const glyphs = (host) => [...host.querySelectorAll("text")].map((t) => t.textContent.codePointAt(0));
  const FLAT = 0xe260, NATURAL = 0xe261;

  it("describes signs by how they look, not by name", () => {
    const text = N.describe({ clef: "treble", notes: [
      timed("C", 0, 5, { ornament: "lowerMordent" }), timed("D", 0, 5, { grace: { note: sp("C", 0, 5), slash: true } }),
      timed("E", 0, 5, { mark: true }),
    ] });
    expect(text).toBe("Treble clef. Notes: C5 with a short zigzag with a vertical stroke above, "
      + "small note C5 with a stroke through its stem, then D5, E5 (marked).");
  });

  it("draws ornament signs, grace notes and marks", () => {
    const { count } = draw({ clef: "treble", notes: [
      timed("C", 0, 5, { ornament: "trill" }), timed("C", 0, 5, { ornament: "turn", mark: true }),
      timed("C", 0, 5, { grace: { note: sp("B", 0, 4), slash: true } }),
    ] });
    expect(count(".vf-ornament")).toBe(2);
    expect(count(".vf-annotation")).toBe(1);
    expect(count(".vf-stavenote")).toBe(4); // the grace note is a stave note too
  });

  it("'bar' carries an accidental to the bar line and cancels it with a natural", () => {
    const { host } = draw({ clef: "treble", accidentals: "bar", barlines: [2], notes: [
      sp("E", -1, 4), sp("E", 0, 4), sp("E", 0, 4), sp("E", -1, 4), sp("E", -1, 4),
    ] });
    expect(glyphs(host).filter((g) => g === FLAT || g === NATURAL)).toEqual([FLAT, NATURAL, FLAT]);
  });

  it("'each' repeats an accidental on every note and cancels it with a natural", () => {
    const { host } = draw({ clef: "treble", accidentals: "each", notes: [
      sp("E", -1, 4), sp("E", 0, 4), sp("E", 0, 4), sp("E", -1, 4), sp("E", -1, 4),
    ] });
    expect(glyphs(host).filter((g) => g === FLAT || g === NATURAL)).toEqual([FLAT, NATURAL, FLAT, FLAT]);
  });
});

describe("notation - performance signs", () => {
  const four = () => [sp("E", 0, 4), sp("F", 0, 4), sp("G", 0, 4), sp("A", 0, 4)];
  const plain = { clef: "treble", notes: four() };
  const ink = (spec) => {
    const { host } = draw(spec);
    return { paths: host.querySelectorAll("path").length, texts: [...host.querySelectorAll("text")].map((t) => t.textContent) };
  };
  const base = ink(plain);

  it("describes articulation, words, dynamics and spanning signs by how they look", () => {
    const notes = four();
    notes[0] = Object.assign({}, notes[0], { articulation: "staccato", dynamic: "p", text: "dolce" });
    notes[3] = Object.assign({}, notes[3], { articulation: "fermata" });
    expect(N.describe({ clef: "treble", notes, slurs: [[0, 3]], hairpins: [[0, 2, "cresc"], [2, 3, "dim"]], ottava: [[1, 2]], pedal: [[0, 3]] }))
      .toBe("Treble clef. Notes: E4 with a dot with the word dolce above marked p, F4, G4, A4 with an arc over a dot. "
        + "A curved line joins notes 1-4. An opening wedge (<) under notes 1-3. A closing wedge (>) under notes 3-4. "
        + "8va and a dashed line over notes 2-3. Ped. and a bracket under notes 1-4.");
  });

  it("describes styled bar lines and first- and second-time brackets", () => {
    expect(N.describe({ clef: "treble", startBar: "repeat-begin", barlines: [1], barStyles: { 1: "repeat-end" }, endBar: "final",
      voltas: [[1, 1, "1."], [2, 3, "2.", true]], notes: four() }))
      .toBe("Treble clef. Notes: a thick then thin bar line with two dots after it, E4, F4, "
        + "a thin then thick bar line with two dots before it, G4, A4, a thin then thick bar line. "
        + "A closed bracket labelled 1. over notes 2-2. A bracket open at its end labelled 2. over notes 3-4.");
  });

  it.each(["staccato", "staccatissimo", "tenuto", "accent", "marcato", "fermata", "upBow", "downBow"])("draws a %s glyph", (articulation) => {
    const notes = four().map((n) => Object.assign({}, n, { articulation }));
    expect(ink({ clef: "treble", notes }).texts.length).toBe(base.texts.length + 4);
  });

  it("prints words above and dynamics below as text", () => {
    const notes = four();
    notes[0] = Object.assign({}, notes[0], { text: "rit.", dynamic: "mf" });
    expect(ink({ clef: "treble", notes }).texts).toEqual(expect.arrayContaining(["rit.", "mf"]));
  });

  it("draws slurs, hairpins and pedal brackets as extra lines", () => {
    for (const extra of [{ slurs: [[0, 3]] }, { hairpins: [[0, 3, "dim"]] }, { pedal: [[0, 3]] }]) {
      const drawn = ink(Object.assign({}, plain, extra));
      expect(drawn.paths, JSON.stringify(extra)).toBeGreaterThan(base.paths);
    }
  });

  it("labels the ottava line and each volta", () => {
    expect(ink(Object.assign({}, plain, { ottava: [[0, 3]] })).texts).toEqual(expect.arrayContaining(["8", "va"]));
    expect(ink(Object.assign({}, plain, { barlines: [1], voltas: [[0, 1, "1."], [2, 3, "2.", true]] })).texts)
      .toEqual(expect.arrayContaining(["1.", "2."]));
  });

  it("describes the metronome mark, time-signature signs, bow marks, spread chords and a multiple-bar rest by how they look", () => {
    const bowed = four();
    bowed[0] = Object.assign({}, bowed[0], { articulation: "downBow" });
    bowed[1] = Object.assign({}, bowed[1], { articulation: "upBow" });
    expect(N.describe({ clef: "treble", timeSignature: "C", tempo: { duration: "q", bpm: 72 }, notes: bowed }))
      .toBe("Treble clef, time signature a C, marked crotchet = 72 above. Notes: E4 with a square bracket open at the bottom above, "
        + "F4 with a narrow V above, G4, A4.");
    const chord = [Object.assign(sp("C", 0, 4), { arpeggio: true }), sp("E", 0, 4), sp("G", 0, 4)];
    expect(N.describe({ clef: "treble", timeSignature: "C|", notes: [chord] }))
      .toBe("Treble clef, time signature a C with a vertical line through it. Notes: C4 and E4 and G4 with a wavy vertical line before it.");
    expect(N.describe({ clef: "treble", timeSignature: "3/4", multiRest: 5 }))
      .toBe("Treble clef, time signature 3/4. A thick bar along the middle line with the number 5 above it.");
  });

  it("draws the metronome mark, the time-signature signs, a spread chord and a multiple-bar rest", () => {
    const glyphs = (spec) => [...draw(spec).host.querySelectorAll("text")].map((t) => t.textContent);
    expect(glyphs(Object.assign({}, plain, { tempo: { duration: "q", bpm: 72 } })).join(" ")).toMatch(/72/);
    expect(glyphs(Object.assign({}, plain, { timeSignature: "C" }))).toContain("\uE08A");
    expect(glyphs(Object.assign({}, plain, { timeSignature: "C|" }))).toContain("\uE08B");
    const chord = (arpeggio) => [Object.assign(sp("C", 0, 4), { arpeggio }), sp("E", 0, 4), sp("G", 0, 4)];
    const marks = (spec) => { const d = ink(spec); return d.paths + d.texts.length; };
    expect(marks({ clef: "treble", notes: [chord(true)] })).toBeGreaterThan(marks({ clef: "treble", notes: [chord(false)] }));
    expect(glyphs({ clef: "treble", timeSignature: "4/4", multiRest: 6 }).join("")).toContain("\uE086");
  });

  it("draws repeat bar lines", () => {
    const { count } = draw(Object.assign({}, plain, { startBar: "repeat-begin", barlines: [1], barStyles: { 1: "repeat-end" }, endBar: "final" }));
    expect(count(".vf-stavebarline")).toBeGreaterThanOrEqual(3);
  });

  it("draws every sign the terms topics can show", () => {
    const r = rng.create("draw-signs");
    for (const s of content.helpers.signs) {
      const { host } = draw(s.spec(r));
      expect(host.querySelector("svg .vf-stave"), s.id).toBeTruthy();
    }
  });
});

describe("notation - wrapping onto systems", () => {
  it("leaves staves with voices of their own whole, however long", () => {
    const voice = Array.from({ length: 20 }, () => ({ letter: "C", accidental: 0, octave: 5, duration: "q" }));
    const spec = { staves: [{ clef: "treble", voices: [voice, voice], barlines: [3] }, { clef: "bass", voices: [voice, voice], barlines: [3] }] };
    expect(N.wrap(spec, 8).map((system) => system.spec)).toEqual([spec]);
  });

  const crotchets = (count) => Array.from({ length: count }, () => timed("C", 0, 5, { duration: "q" }));

  it("leaves a spec that fits as it is", () => {
    const spec = { notes: crotchets(8) };
    expect(N.wrap(spec, 8)).toEqual([{ first: 0, last: 7, spec }]);
  });

  it("breaks at a bar line near the even split, re-basing what each system holds", () => {
    const spec = {
      clef: "bass", timeSignature: "3/4", notes: crotchets(18), barlines: [2, 5, 8, 11, 14],
      beams: [[3, 4], [9, 10]], endBar: "final",
    };
    const parts = N.wrap(spec, 12);
    expect(parts.map((p) => [p.first, p.last])).toEqual([[0, 8], [9, 17]]);
    expect(parts[0].spec).toMatchObject({ clef: "bass", timeSignature: "3/4", barlines: [2, 5], beams: [[3, 4]] });
    expect(parts[0].spec.endBar).toBeUndefined();
    expect(parts[1].spec).toMatchObject({ clef: "bass", barlines: [2, 5], beams: [[0, 1]], endBar: "final" });
    expect(parts[1].spec.timeSignature).toBeUndefined();
  });

  it("never breaks inside a beam or across a tie when it can help it, and ends a mid-bar system bare", () => {
    const notes = crotchets(10);
    notes[4] = timed("C", 0, 5, { duration: "q", tieToNext: true });
    notes[5] = timed("D", 0, 5, { duration: "8" });
    notes[6] = timed("E", 0, 5, { duration: "8" });
    const parts = N.wrap({ notes, beams: [[5, 6]] }, 8);
    expect(parts.map((p) => p.last)).toEqual([3, 9]);
    expect(parts[0].spec.endBar).toBe("none");
    parts.forEach((p) => draw(p.spec));
  });
});

describe("notation - text over rests", () => {
  it("is level with text over a note whose stem is as high", () => {
    const { host } = draw({ clef: "treble", notes: [timed("A", 0, 4, { duration: "q", text: "1" }), { rest: true, duration: "q", text: "2" }] });
    const height = (text) => Number([...host.querySelectorAll("text")].find((t) => t.textContent === text).getAttribute("y"));
    expect(height("2")).toBe(height("1"));
  });
});

describe("notation - whole-bar rests", () => {
  it.each(["treble", "bass", "alto", "tenor"])("hangs a semibreve rest from the fourth line in the %s clef", (clef) => {
    const draws = vi.spyOn(globalThis.VexFlow.StaveNote.prototype, "draw");
    draw({ clef, notes: [{ rest: true, duration: "w" }, { rest: true, duration: "h" }] });
    const lines = draws.mock.contexts.map((note) => note.getKeyProps()[0].line);
    draws.mockRestore();
    expect(lines).toEqual([4, 3]);
  });

  const crotchets = (count) => Array.from({ length: count }, (_, i) => timed("CDEFGAB"[i], 0, 4, { duration: "q" }));
  const restWidth = () => new globalThis.VexFlow.StaveNote({ keys: ["b/4"], duration: "wr" }).getGlyphWidth();

  it.each([["2/4", 2], ["3/4", 3], ["4/4", 4]])("centres a semibreve rest that fills a bar of %s between its bar lines", (sig, beats) => {
    const { host, layout } = draw({
      clef: "treble", timeSignature: sig, barlines: [beats - 1, beats],
      notes: [...crotchets(beats), { rest: true, duration: "w" }, ...crotchets(beats)],
    });
    const lines = [...host.querySelectorAll(".vf-stavebarline rect")].map((r) => Number(r.getAttribute("x"))).sort((a, b) => a - b);
    expect(lines).toHaveLength(4);
    const mid = (lines[1] + lines[2]) / 2;
    expect(headXs(layout, beats)[0] + restWidth() / 2).toBeCloseTo(mid, 0);
    expect(layout.columnX[beats]).toBeCloseTo(headXs(layout, beats)[0], 3);
  });

  it("leaves a semibreve rest that does not fill its bar on its beat", () => {
    const bar = (first) => ({ clef: "treble", timeSignature: "4/2", notes: [first, timed("C", 0, 5, { duration: "w" })] });
    const withRest = draw(bar({ rest: true, duration: "w" })).layout;
    const withNote = draw(bar(timed("A", 0, 4, { duration: "w" }))).layout;
    expect(withRest.columnX[0]).toBeCloseTo(withNote.columnX[0], 3);
    expect(withRest.columnX[1]).toBeGreaterThan(withRest.columnX[0]);
  });
});

describe("notation - brackets over groups of notes", () => {
  const spec = { clef: "treble", notes: ["C", "D", "E", "F"].map((l) => timed(l, 0, 5, { duration: "q" })), brackets: [[0, 1, "A"], [2, 2, "B"]] };

  it("prints each label above its own notes", () => {
    const { host, layout } = draw(spec);
    const labels = [...host.querySelectorAll("text")].filter((t) => /^[AB]$/.test(t.textContent)).map((t) => [t.textContent, Number(t.getAttribute("x"))]);
    expect(labels.map(([text]) => text)).toEqual(["A", "B"]);
    expect(labels[0][1]).toBeGreaterThan(layout.columnX[0]);
    expect(labels[0][1]).toBeLessThan(layout.columnX[1]);
    expect(labels[1][1]).toBeGreaterThan(layout.columnX[1]);
    expect(labels[1][1]).toBeLessThan(layout.columnX[3]);
  });

  it("reads each one out", () => {
    const { notation } = globalThis.MTT;
    expect(notation.describe(spec)).toContain("A bracket labelled A over notes 1-2. A bracket labelled B over note 3.");
    expect(notation.describe({ ...spec, brackets: [[1, 3]] })).toContain("A bracket over notes 2-4.");
  });
});

describe("two voices on a stave", () => {
  it("stay in step after a bar line, on every stave", () => {
    const voice = (letter, octave) => Array.from({ length: 4 }, () => ({ letter, accidental: 0, octave, duration: "h" }));
    const stave = (clef, voices) => ({ clef, barlines: [1], voices });
    const { staves } = N.render(document.createElement("div"), { brace: true, staves: [
      stave("treble", [voice("E", 5), voice("G", 4)]), stave("bass", [voice("C", 4), voice("C", 3)])] });
    const [first, ...others] = staves.flatMap(({ voices }) => voices.map(({ columnX }) => columnX));
    expect(first).toHaveLength(4);
    others.forEach((xs) => xs.forEach((x, i) => expect(x).toBeCloseTo(first[i], 1)));
  });

  it("each print a sign again after a bar line", () => {
    const sharp = () => ({ letter: "G", accidental: 1, octave: 4, duration: "w" });
    const high = () => ({ letter: "E", accidental: 0, octave: 5, duration: "w" });
    const glyphs = (barlines) => {
      const host = document.createElement("div");
      N.render(host, { clef: "treble", accidentals: "bar", barlines, voices: [[high(), high()], [sharp(), sharp()]] });
      return host.querySelectorAll("text").length;
    };
    expect(glyphs([0])).toBe(glyphs([]) + 1);
  });
});

describe("notation - staves that sound together", () => {
  const quarter = (letter, octave) => timed(letter, 0, octave, { duration: "q" });
  const rest = timed("B", 0, 4, { duration: "w", rest: true });
  const flats = M.keySignature("Ab", "major");
  const bars = (clef, keySignature, first, second, extra) => ({ clef, keySignature, timeSignature: "3/4", notes: [...first, ...second], barlines: [first.length - 1], ...extra });
  const three = (octave) => [quarter("C", octave), quarter("D", octave), quarter("E", octave)];

  it("line up under different clefs and key signatures, after a whole bar's rest", () => {
    const { layout } = draw({ staves: [
      bars("treble", flats, three(5), three(5)), bars("alto", null, [rest], three(4)), bars("bass", null, three(3), three(3)),
    ] });
    const [top, middle, low] = layout.staves.map((s) => s.voices[0].columnX);
    [0, 3, 4, 5].forEach((c) => expect(low[c]).toBeCloseTo(top[c], 0));
    [0, 1, 2].forEach((c) => expect(middle[c + 1]).toBeCloseTo(top[c + 3], 0));
  });

  it("take the length of a bar's rest from a metre that is not printed", () => {
    const at = (timing) => {
      const [top, low] = draw({ staves: [[three(5), three(5)], [[rest], three(4)]].map(([a, b]) => ({ ...bars("treble", null, a, b), timeSignature: undefined, ...timing })) }).layout.staves;
      return low.voices[0].columnX[1] - top.voices[0].columnX[3];
    };
    expect(at({ metre: "3/4" })).toBeCloseTo(0, 0);
  });

  it("print each part's name to the left, on two lines if it is long", () => {
    const { host } = draw({ staves: [{ ...bars("treble", null, three(5), three(5)), name: "viola" }, { ...bars("treble", null, three(5), three(5)), name: "clarinet in B♭" }] });
    const words = [...host.querySelectorAll("text")].map((t) => t.textContent);
    expect(words).toEqual(expect.arrayContaining(["viola", "clarinet", "in B♭"]));
  });
});

describe("notation - words over a stave", () => {
  it("leaves room for words piled above each other", () => {
    const words = ["colla voce", "ritardando", "diminuendo", "morendo"];
    const { host } = draw({ clef: "treble", notes: words.map((text) => timed("C", 0, 6, { text, duration: "16" })) });
    const [, top] = host.querySelector("svg").getAttribute("viewBox").split(" ").map(Number);
    const ys = [...host.querySelectorAll("text")].filter((t) => words.includes(t.textContent)).map((t) => Number(t.getAttribute("y")));
    expect(ys).toHaveLength(4);
    expect(Math.min(...ys) - 14).toBeGreaterThanOrEqual(top);
  });
});
