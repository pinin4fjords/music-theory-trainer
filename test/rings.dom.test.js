// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import ringing from "../src/content/rings.js";
import { bootApp, buttonByText, main } from "./app-harness.js";

const { music: M, notation: N } = globalThis.MTT;
const { found, near, ringed, on, columns } = ringing;
const OBJECTIVE = "analysis.extract.g1";

const MUSIC = `<div class="staff-wrap">${N.staffHTML({ clef: "treble", notes: ["C", "E", "G", "B"].map((n) => M.parseSpelled(n)) })}</div>`;
const meta = { objectiveId: OBJECTIVE, taskKind: "analyse", strand: "notation", difficulty: 1 };
const thirds = ringed(found("major 3rd", [columns(0, 1), columns(2, 3)]), near("minor 3rd, not counted", [columns(1, 2)]));
const PARTS = [
  { prompt: "How many major 3rds?", choices: ["1", "2", "3"], answer: "2", explanation: "Two.", ...thirds },
  { prompt: "Name the first note.", choices: ["C", "D", "E"], answer: "C", explanation: "C.", ...ringed(found("the first note", [[on(0)]])) },
  { prompt: "How fast?", choices: ["slow", "fast"], answer: "slow", explanation: "Slow." },
];

const marks = () => [...main().querySelectorAll(".staff-ring")].map((ring) => ring.classList.contains("near"));
const key = () => [...main().querySelectorAll(".ring-key li")].map((li) => li.textContent);
const pick = (text) => [...main().querySelectorAll(".choice:not(:disabled)")].find((b) => b._choice === text).click();
const nextPart = () => main().querySelector(".extract-next:not(:disabled)").click();

let instance;
const ask = (q) => instance.router.navigate("quiz", { single: { id: "ring-test", grade: 1, title: "Ring test", questions: () => ({ prompt: `Look at this.${MUSIC}`, a11yText: "Look at this.", meta, ...q }) } });
const settled = (marked) => vi.waitFor(() => expect(marks()).toEqual(marked));

beforeEach(() => {
  instance = bootApp({ seed: "rings-dom", state: { stateVersion: 4, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false } } });
});

describe("DOM - rings on the music", () => {
  it("show each part's answer once it is answered, and only while that part is on screen", async () => {
    ask({ extract: { parts: PARTS } });
    expect(marks()).toEqual([]);
    pick("1");
    await settled([false, false, true]);
    expect(key()).toEqual(["major 3rd", "minor 3rd, not counted"]);
    nextPart();
    await settled([]);
    expect(key()).toEqual([]);
    pick("C");
    await settled([false]);
    nextPart();
    pick("slow");
    await settled([]);
    main().querySelectorAll("[role=tab]")[0].click();
    await settled([false, false, true]);
  });

  it("show the answer to a question with one thing to find", async () => {
    const { rings, ...only } = PARTS[0];
    ask({ ...only, prompt: `How many major 3rds?${MUSIC}`, rings, meta: { ...meta, objectiveId: "keys.scale.check.g1" } });
    expect(marks()).toEqual([]);
    expect(key()).toEqual([]);
    pick("2");
    await settled([false, false, true]);
    expect(key()).toEqual(["major 3rd", "minor 3rd, not counted"]);
  });

  it("join two notes across a line break with two open halves", async () => {
    ask({ extract: { parts: [{ ...PARTS[0], ...ringed(found("major 3rd", [[on(3), on(0, { staff: 1 })]])) }, PARTS[2]] }, prompt: `Look at this.${MUSIC}${MUSIC}` });
    pick("2");
    await settled([false, false]);
    expect([...main().querySelectorAll(".staff-ring")].map((ring) => ring.tagName)).toEqual(["path", "path"]);
  });

  it("can be shown for any part when going over a missed set", async () => {
    ask({ extract: { parts: PARTS } });
    pick("1"); nextPart();
    pick("D"); nextPart();
    pick("fast");
    buttonByText(/^Finish$/).click();
    const item = main().querySelector(".miss-review-item");
    item.open = true;
    item.dispatchEvent(new Event("toggle"));
    expect(marks()).toEqual([]);
    const buttons = [...item.querySelectorAll(".ring-show button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Show on the music: part 1", "Show on the music: part 2"]);
    buttons[0].click();
    await settled([false, false, true]);
    buttons[1].click();
    await settled([false]);
  });
});
