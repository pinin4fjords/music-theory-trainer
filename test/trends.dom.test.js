// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { bootApp } from "./app-harness.js";
import { cardStates } from "./srs-fixtures.js";

const { srs, trends, topics, content } = globalThis.MTT;
const NOW = new Date(2026, 2, 18, 12).getTime();
const week = (ago) => srs.dayKey(trends.weekStart(NOW, -ago));
const tally = (answers, earned, secureBefore, secure) => ({ answers, evidence: answers, earned, secureBefore, secure });
const { secure: card } = cardStates(NOW);
const secured = Object.fromEntries(topics.list(content, { curriculum: "written" })
  .filter((t) => t.grade === 3).flatMap((t) => t.objectives).slice(0, 5).map((o) => [o.id, card]));

function progress(weeklyResults, srsMap = secured) {
  const inst = bootApp({ now: () => NOW, state: { stateVersion: 4, srs: srsMap, totalAnswered: 6, weeklyResults, settings: { grade: 3, gradeChosen: true, sound: false } } });
  inst.router.navigate("progress");
  return document.querySelector(".trends-card");
}
const rows = (view) => [...view.querySelectorAll(".trend-row")];
const cells = (row) => [...row.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));

describe("Progress - week by week", () => {
  it("shows each grade practised, theory and aural apart, with the working grade open", () => {
    const view = progress({
      [week(5)]: { "written-2": tally(20, 10, 1, 1), "written-3": tally(20, 12, 2, 4) },
      [week(1)]: { "written-3": tally(20, 18, 4, 5), "aural-0": tally(2, 1, 0, 0) },
    });
    expect(rows(view).map((row) => row.querySelector("summary").firstChild.textContent.trim()))
      .toEqual(["Theory, Grade 2", "Theory, Grade 3", "Aural, Initial Grade"]);
    expect(rows(view).map((row) => row.open)).toEqual([false, true, false]);
    const row = rows(view)[1];
    expect(row.querySelector("summary").textContent).toContain("2 → 5 secure in 6 weeks");
    expect(row.querySelector("p").textContent).toMatch(/^90% accuracy in the last 4 weeks, up from 60% in the 4 before\.$/);
    expect(cells(row).map((r) => [r[0], r[1], r[2].split(" ")[0]])).toEqual([["20", "90%", "5"], ["20", "60%", "4"]]);
    expect(row.querySelectorAll(".trend-chart")).toHaveLength(2);
    expect(view.textContent).toContain("not exam marks");
  });

  it("marks weeks with few answers, and does not compare them", () => {
    const row = rows(progress({ [week(0)]: { "written-3": tally(1, 0, 5, 5) } }))[0];
    expect(row.querySelectorAll(".trend-chart .few")).toHaveLength(1);
    expect(row.querySelector(".trend-key").textContent).toContain("fewer than 5 answers");
    expect(row.querySelector("p").textContent).toMatch(/^0% accuracy in the last 4 weeks, from 1 answer\.$/);
    expect(row.querySelector("summary").textContent).toMatch(/ 5 secure$/);
  });

  it("builds a grade's charts when it is opened", async () => {
    const row = rows(progress({ [week(0)]: { "written-3": tally(9, 9, 0, 1), "aural-3": tally(9, 9, 0, 1) } })).find((r) => !r.open);
    expect(row.querySelector(".trend-chart")).toBeNull();
    row.open = true;
    await vi.waitFor(() => expect(row.querySelectorAll(".trend-chart")).toHaveLength(2));
  });

  it("says when it will start for progress saved without weekly results", () => {
    const view = progress(undefined);
    expect(rows(view)).toEqual([]);
    expect(view.textContent).toContain("from your next answer");
  });

  it("waits for a first answer", () => {
    expect(progress(undefined, {})).toBeNull();
  });
});
