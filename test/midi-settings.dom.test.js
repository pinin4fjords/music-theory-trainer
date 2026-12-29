// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { openPage } from "./app-harness.js";

const { midiInput } = globalThis.MTT;

const learner = (settings) => ({ stateVersion: 4, srs: {}, settings: { grade: 4, gradeChosen: true, ...settings } });

function fakeMidi(ports) {
  const port = { id: "kbd", name: "ATX4 Bluetooth", manufacturer: "Kawai", state: "connected", onmidimessage: null };
  const access = { inputs: new Map((ports || [port]).map((p) => [p.id, p])), onstatechange: null };
  return { port, midi: midiInput.create({ navigator: { requestMIDIAccess: () => Promise.resolve(access) }, now: () => 0 }) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const $ = (id) => document.getElementById(id);

describe("settings: MIDI keyboard", () => {
  beforeEach(() => { window.location.hash = ""; });

  it("stays hidden in a browser without Web MIDI", () => {
    openPage({ state: learner(), midi: midiInput.create({ navigator: {} }), seed: "s" });
    expect($("midi-row").hidden).toBe(true);
  });

  it("connects on request, names the input and shows the notes played", async () => {
    const { midi, port } = fakeMidi();
    const { store } = openPage({ state: learner(), midi, seed: "s" });
    expect($("midi-row").hidden).toBe(false);
    expect($("midi-status").hidden).toBe(true);

    $("midi-toggle").click();
    await flush();
    expect(store.settings().midi).toBe(true);
    expect($("midi-toggle").textContent).toBe("Disconnect");
    expect($("midi-status").textContent).toBe("ATX4 Bluetooth");

    port.onmidimessage({ data: Uint8Array.from([0x90, 61, 70]), timeStamp: 5 });
    expect($("midi-status").textContent).toBe("ATX4 Bluetooth · C♯4");
    port.onmidimessage({ data: Uint8Array.from([0x90, 65, 70]), timeStamp: 6 });
    port.onmidimessage({ data: Uint8Array.from([0x90, 68, 70]), timeStamp: 7 });
    expect($("midi-status").textContent).toBe("ATX4 Bluetooth · C♯4 F4 G♯4");
    [61, 65, 68].forEach((n, i) => port.onmidimessage({ data: Uint8Array.from([0x80, n, 0]), timeStamp: 8 + i }));
    expect($("midi-status").textContent).toBe("ATX4 Bluetooth · C♯4 F4 G♯4");
  });

  it("reconnects at start-up when the learner connected last time", async () => {
    const { midi } = fakeMidi();
    openPage({ state: learner({ midi: true }), midi, seed: "s" });
    await flush();
    expect(midi.isConnected()).toBe(true);
    expect($("midi-toggle").textContent).toBe("Disconnect");
  });

  it("disconnects and remembers the choice", async () => {
    const { midi } = fakeMidi();
    const { store } = openPage({ state: learner({ midi: true }), midi, seed: "s" });
    await flush();
    $("midi-toggle").click();
    expect(midi.isConnected()).toBe(false);
    expect(store.settings().midi).toBe(false);
    expect($("midi-status").hidden).toBe(true);
  });

  it("explains a refused request and does not retry at the next start-up", async () => {
    const midi = midiInput.create({ navigator: { requestMIDIAccess: () => Promise.reject(new Error("Permission denied")) } });
    const { store } = openPage({ state: learner(), midi, seed: "s" });
    $("midi-toggle").click();
    await flush();
    expect($("midi-status").textContent).toBe("Could not connect: Permission denied");
    expect(store.settings().midi).toBe(false);
  });
});
