// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bootApp, buttonByText, connectedPiano, learnerRecord, main } from "./app-harness.js";
import audio from "../src/audio.js";
import midiInput from "../src/midi-input.js";
import music from "../src/music.js";
import RM from "../src/rhythm-model.js";
import phrases from "../src/content/phrases.js";

const { build } = phrases;
const status = () => main().querySelector(".echo-status").textContent;
const reveal = () => main().querySelector(".echo-reveal");
let phrase, events, phases;

beforeEach(() => {
  phases = [];
  events = vi.spyOn(audio, "events").mockImplementation(() => {});
  vi.spyOn(audio, "after").mockImplementation((fn) => { phases.push(fn); });
  vi.spyOn(phrases, "build").mockImplementation((...args) => (phrase = build(...args)));
});
afterEach(() => vi.restoreAllMocks());

const passTime = () => { while (phases.length) phases.shift()(); };
async function open(options) {
  const { midi, press } = await connectedPiano();
  const inst = bootApp({ sound: true, midi, ...options });
  inst.router.navigate("play", "call-response");
  const midis = phrase.notes.map((n) => n.midi);
  return { inst, press, midis };
}
const start = () => { buttonByText(/Start/).click(); passTime(); };

describe("Call and response", () => {
  it("plays the key chord, the starting note and two notes, and then a longer round alone", async () => {
    const { press, midis } = await open();
    buttonByText(/Start/).click();
    expect(events.mock.calls[0][0].map((e) => e.notes)).toEqual([phrase.chord, [midis[0]], [midis[0]], [midis[1]]]);
    passTime();
    press(midis[0]);
    expect(status()).toBe("1 of 2");
    press(midis[1]);
    passTime();
    expect(events.mock.calls[1][0].map((e) => e.notes)).toEqual(midis.slice(0, 3).map((m) => [m]));
    expect(status()).toContain("all 3 notes");
  });

  it("keeps who wrote it back until the end, and shows the tune once it is complete", async () => {
    const { press, midis } = await open();
    expect(reveal().hidden).toBe(true);
    start();
    for (let n = 2; n <= midis.length; n++) {
      midis.slice(0, n).forEach((m) => press(m));
      passTime();
    }
    expect(reveal().hidden).toBe(false);
    expect(reveal().querySelector("h2").textContent).toBe("All 10 notes, by ear");
    expect(reveal().querySelector(".excerpt-credit")).toBeTruthy();
    buttonByText(/Hear the whole phrase/).click();
    expect(events.mock.calls.at(-1)[0].map((e) => music.spelledToMidi(e.notes[0]))).toEqual(midis);
  });

  it("names the note played and the one wanted after a miss, and offers the tune again", async () => {
    const { press, midis } = await open();
    start();
    press(midis[0]);
    press(midis[1] + 1);
    expect(reveal().querySelector("h2").textContent).toBe("Here is the tune");
    expect(reveal().querySelector(".echo-miss").textContent).toMatch(/^Note 2, coloured above, is .+\. You played .+\.$/);
    expect(JSON.parse(reveal().querySelector(".staff").dataset.staff).notes.findIndex((n) => n.picked)).toBe(phrase.written.events.findIndex((e) => e.place === 1));
    expect(JSON.parse(reveal().querySelector(".echo-played .staff").dataset.staff).notes).toHaveLength(2);
    buttonByText(/Try it again/).click();
    passTime();
    expect(reveal().hidden).toBe(true);
    expect(status()).toContain("all 2 notes");
  });

  it("ignores keys pressed before it has finished playing", async () => {
    const { press, midis } = await open();
    press(midis[0] + 1);
    buttonByText(/Start/).click();
    press(midis[0] + 1);
    expect(reveal().hidden).toBe(true);
  });

  it("lets a player join in before the round has finished sounding", async () => {
    const { press, midis } = await open();
    buttonByText(/Start/).click();
    press(midis[0]);
    phases.shift()();
    expect(status()).toBe("1 of 2");
    press(midis[1]);
    expect(status()).toContain("That's it");
  });

  it("names a wrong note as the key writes it", async () => {
    phrases.build.mockImplementation((grade) => (phrase = build(grade, phrases.pieces(grade).find((p) => p.facts.key.key === "D" && p.facts.key.mode === "minor"))));
    const { press, midis } = await open();
    start();
    press(midis[0]);
    const leading = [61, 73].find((m) => m !== midis[1]);
    press(leading);
    expect(reveal().querySelector(".echo-miss").textContent).toMatch(/You played C♯/);
  });

  it("clears the round when sound is turned off, and starts it again on request", async () => {
    const { press, midis } = await open();
    start();
    press(midis[0]);
    press(midis[1]);
    audio.setEnabled(false);
    expect(status()).toBe("");
    audio.setEnabled(true);
    phases = [];
    buttonByText(/Hear it again/).click();
    passTime();
    expect(status()).toContain("all 3 notes");
  });

  it("brings the on-screen keyboard when the MIDI piano goes away, or none is plugged in", async () => {
    const { inst } = await open();
    expect(main().querySelector(".kb")).toBeNull();
    inst.ctx.midi.disconnect();
    expect(main().querySelector(".kb")).toBeTruthy();
    const empty = midiInput.create({ navigator: { requestMIDIAccess: () => Promise.resolve({ inputs: new Map(), onstatechange: null }) } });
    await empty.connect();
    await open({ midi: empty });
    expect(main().querySelector(".kb")).toBeTruthy();
  });

  it("works from the on-screen keyboard", async () => {
    await open({ midi: undefined });
    start();
    const key = (m) => main().querySelector(`.kb-key[data-midi="${m}"]`);
    expect(key(phrase.notes[0].midi).getAttribute("aria-pressed")).toBe("true");
    phrase.notes.slice(0, 2).forEach((n) => key(n.midi).click());
    expect(status()).toContain("That's it");
  });

  it("stops listening when left, and leaves the learner's record alone", async () => {
    const { inst, press, midis } = await open();
    const before = learnerRecord(inst);
    start();
    press(midis[0] + 1);
    buttonByText(/Another tune/).click();
    inst.router.navigate("home");
    expect(() => press(midis[0])).not.toThrow();
    expect(learnerRecord(inst)).toBe(before);
  });

  it("offers to turn sound on first", async () => {
    await open({ sound: false });
    buttonByText(/Start/).click();
    expect(events).not.toHaveBeenCalled();
    expect(main().textContent).toMatch(/sound/i);
  });
});

describe("the tune as printed", () => {
  it.each([1, 3, 5])("lasts as long as it sounds, bar by bar, in every Grade %i phrase", (grade) => {
    phrases.pieces(grade).forEach((piece) => {
      const { notes, written: { events: printed, barlines, timeSignature } } = build(grade, piece);
      const spans = RM.spans({ events: printed });
      const upbeat = RM.metre(timeSignature).bar - (barlines.length ? spans[barlines[0]][1] : 0);
      const places = printed.flatMap((e, i) => (!e.rest && !printed[i - 1]?.tieToNext ? [i] : []));
      expect(places.map((i) => printed[i].place), piece.id).toEqual(notes.map((_, i) => i));
      notes.forEach((n, i) => expect(spans[places[i]][0] / RM.TICKS_PER_CROTCHET, piece.id).toBeCloseTo(n.at, 6));
      barlines.forEach((b) => expect((spans[b][1] + upbeat) % RM.metre(timeSignature).bar, piece.id).toBe(0));
    });
  });
});
