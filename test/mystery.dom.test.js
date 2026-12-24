// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { bootApp, buttonByText } from "./app-harness.js";
import auralData from "../src/content/aural/data.js";
import mystery from "../src/content/mystery.js";
import excerpts from "../src/content/aural/excerpts.js";

const main = () => document.getElementById("main");
const reveal = () => main().querySelector(".mystery-reveal");
const guess = (period) => [...main().querySelectorAll(".mystery-periods button")].find((b) => b.textContent.startsWith(period));
let date = 1;
function open() {
  // A day of its own, as the view keeps a day's guesses.
  const day = new Date(2027, 0, date++, 9);
  const inst = bootApp({ now: () => day.getTime() });
  inst.router.navigate("play", "mystery-piece");
  const piece = mystery.pieceFor(`2027-01-${String(day.getDate()).padStart(2, "0")}`, excerpts.matching("period"));
  const answer = piece.facts.period.name;
  return { inst, piece, answer, wrong: auralData.PERIODS.filter((p) => p !== answer) };
}

describe("Mystery piece", () => {
  it("keeps the composer back through wrong guesses, then credits the piece", () => {
    const { piece, answer, wrong } = open();
    const visible = () => [...main().querySelectorAll(".card:not([hidden])")].map((c) => c.textContent).join(" ");
    guess(wrong[0]).click();
    expect(main().querySelector(".mystery-status").textContent).toContain(`Not ${wrong[0]}`);
    expect(guess(wrong[0]).disabled).toBe(true);
    expect(guess(wrong[0]).textContent).toContain("Not this one");
    expect(visible()).not.toContain(piece.composer);
    guess(answer).click();
    expect(reveal().hidden).toBe(false);
    expect(reveal().querySelector("h2").textContent).toBe(`${answer}: found in 2 guesses, with no clues`);
    expect(visible()).toContain(piece.composer);
  });

  it("gives clues one at a time until they run out", () => {
    const { piece, answer } = open();
    const clues = mystery.clues(piece);
    clues.forEach((clue, i) => {
      buttonByText(/Give me a clue/).click();
      expect([...main().querySelectorAll(".mystery-clues li")].map((li) => li.textContent)).toEqual(clues.slice(0, i + 1));
    });
    expect(buttonByText(/Give me a clue/).hidden).toBe(true);
    expect(document.activeElement.textContent).toBe(clues[clues.length - 1]);
    guess(answer).click();
    expect(main().querySelector(".mystery-clues").hidden).toBe(true);
    expect(reveal().querySelector("h2").textContent).toContain(`found in 1 guess, with ${clues.length} clues`);
  });

  it("keeps the day's guesses when left, and the learner's record untouched", () => {
    const { inst, answer, wrong } = open();
    const record = () => { const { srs, totalAnswered, weeklyResults, gradeHistory, streak } = inst.store.get(); return JSON.stringify({ srs, totalAnswered, weeklyResults, gradeHistory, streak }); };
    const before = record();
    guess(wrong[1]).click();
    inst.router.navigate("home");
    inst.router.navigate("play", "mystery-piece");
    expect(guess(wrong[1]).disabled).toBe(true);
    guess(answer).click();
    inst.router.navigate("home");
    inst.router.navigate("play", "mystery-piece");
    expect(reveal().hidden).toBe(false);
    expect(record()).toBe(before);
  });
});
