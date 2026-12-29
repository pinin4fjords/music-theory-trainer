// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import { bootApp, buttonByText, chooseInHeader, fakeStore, finishSession, main, pageBody } from "./app-harness.js";

const NOW = 1700000000000;

let inst;
function boot(settings = {}) {
  inst = bootApp({
    seed: "nav", now: () => NOW,
    state: { stateVersion: 4, srs: {}, settings: { grade: 4, gradeChosen: true, ...settings } },
  });
}

const heading = () => main().querySelector("h1").textContent;
const current = () => [...document.querySelectorAll('header.appbar [aria-current="page"], nav.subtabs:not([hidden]) [aria-current="page"]')]
  .map((el) => el.dataset.section || el.dataset.tab);
const homeCards = () => [...main().querySelectorAll("#home-cards button")];

function finishMock() {
  inst.store.recordMock({
    seed: 1, grade: 4, finishedAt: NOW, limitMin: 90, earned: 60, marks: 75,
    items: [{ section: "Rhythm", value: 1, marks: 1, earned: 1, picks: [], answers: [] }],
  });
}

beforeEach(() => boot());

describe("nav - top-level destinations", () => {
  it("marks one destination current per view, grouping related pages", () => {
    const cases = [
      ["home", ["home"]],
      ["exams", ["exams"]],
      ["mock", ["exams"]],
      ["aural-test", ["exams"]],
      ["progress", ["progress"]],
      ["placement", ["progress"]],
      ["reference", ["library", "reference"]],
      ["play", ["library", "play"]],
      ["learn", ["learn", "learn"]],
      ["aural", ["learn", "aural"]],
      ["teach", ["learn", "learn"]],
      ["data", []],
      ["credits", []],
      ["about", []],
    ];
    cases.forEach(([view, want]) => {
      inst.router.navigate(view);
      expect(current(), view).toEqual(want);
    });
  });

  it("the Exams tab opens a page offering Mock papers and Aural tests", () => {
    document.querySelector('nav.tabs [data-tab="exams"]').click();
    expect(heading()).toBe("Exams");
    const titles = [...main().querySelectorAll(".exam-card h2")].map((h) => h.textContent);
    expect(titles).toEqual(["Mock papers", "Aural tests"]);
    expect([...main().querySelectorAll(".exam-last")].map((p) => p.textContent)).toEqual(["Not tried yet.", "Not tried yet."]);
    buttonByText(/^Set up the tests$/).click();
    expect(heading()).toBe("Aural tests");
  });

  it("shows the latest mock paper result on the Exams page", () => {
    finishMock();
    inst.router.navigate("exams");
    expect(main().querySelector(".exam-last").textContent).toMatch(/^Last result: Grade 4: 80%, /);
  });

  it("Mock papers and Aural tests lead back to Exams", () => {
    ["mock", "aural-test"].forEach((view) => {
      inst.router.navigate(view);
      main().querySelector(".back-link").click();
      expect(inst.router.getCurrent()).toBe("exams");
    });
  });

  it("the settings menu holds settings, with links to the level check and Your data", () => {
    const links = [...document.querySelectorAll("#settings-menu button.menu-link")];
    expect(links.map((b) => b.textContent.trim())).toEqual(["Check my level›", "Your data›"]);
    expect(links[0].previousElementSibling.querySelector("#auto-grade-toggle")).not.toBeNull();
    document.getElementById("settings-toggle").click();
    links[0].click();
    expect(inst.router.getCurrent()).toBe("placement");
    expect(document.getElementById("settings-menu").hidden).toBe(true);
  });
});

describe("nav - credits", () => {
  it("the footer links to a page naming every music source", async () => {
    document.querySelector('footer a[href="#credits"]').click();
    await vi.waitFor(() => expect(heading()).toBe("Credits"));
    excerpts.SOURCES.forEach((s) => {
      expect(main().querySelector(`a[href="${s.url}"]`)?.textContent).toBe(s.name);
    });
  });
});

describe("nav - about", () => {
  it("opens from the header and the footer, and leads to the credits", async () => {
    for (const place of ["header", "footer"]) {
      inst.router.navigate("home");
      document.querySelector(`${place} a[href="#about"]`).click();
      await vi.waitFor(() => expect(heading()).toBe("About Motif"));
    }
    expect(main().querySelector('a[href="#credits"]')).not.toBeNull();
  });
});

describe("nav - the pages of a section", () => {
  const top = (section) => document.querySelector(`nav.tabs [data-section="${section}"]`);
  const strip = () => document.querySelector("nav.subtabs:not([hidden])");
  const tab = (name) => strip().querySelector(`[data-tab="${name}"]`);
  const reload = () => {
    const state = inst.store.get();
    document.body.innerHTML = pageBody;
    window.location.hash = "";
    inst = globalThis.MTT.app.boot({ document, storage: fakeStore({ state }), now: () => NOW, seed: "nav" });
  };

  it("has five top-level tabs, all plain buttons", () => {
    const tabs = [...document.querySelectorAll("nav.tabs > *")];
    expect(tabs.map((b) => b.textContent.trim())).toEqual(["Home", "Learn", "Exams", "Progress", "Library"]);
    tabs.forEach((b) => {
      expect(b.tagName).toBe("BUTTON");
      expect(b.hasAttribute("aria-expanded")).toBe(false);
    });
  });

  it.each([
    ["learn", "Learn", ["Theory", "Aural"], "Theory lessons"],
    ["library", "Library", ["Reference", "Explainers", "Playground"], "Reference"],
  ])("%s opens a page with its strip in a labelled nav, straight after the header", (section, label, names, title) => {
    top(section).click();
    expect(heading()).toBe(title);
    expect(document.activeElement).toBe(main().querySelector("h1"));
    expect(strip().getAttribute("aria-label")).toBe(label);
    expect([...strip().querySelectorAll("button")].map((b) => b.textContent)).toEqual(names);
    expect(document.querySelectorAll("nav.subtabs:not([hidden])")).toHaveLength(1);
    expect(strip().compareDocumentPosition(main()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no strip on other pages", () => {
    top("learn").click();
    ["home", "exams", "progress", "data", "quiz"].forEach((view) => {
      inst.router.navigate(view);
      expect(strip(), view).toBeNull();
      expect(document.documentElement.hasAttribute("data-subtabs"), view).toBe(false);
    });
  });

  it("each opens on the page last used, after a reload too", () => {
    top("learn").click();
    tab("aural").click();
    expect(heading()).toBe("Aural lessons");
    top("library").click();
    tab("play").click();
    top("learn").click();
    expect(inst.router.getCurrent()).toBe("aural");
    reload();
    top("library").click();
    expect(inst.router.getCurrent()).toBe("play");
    top("learn").click();
    expect(inst.router.getCurrent()).toBe("aural");
    inst.router.navigate("teach");
    top("learn").click();
    expect(inst.router.getCurrent()).toBe("learn");
  });

  it("ignores a remembered page the section does not hold", () => {
    localStorage.setItem(globalThis.MTT.ui.controllers.sections.KEY, JSON.stringify({ learn: "nonsense", library: 3 }));
    reload();
    top("learn").click();
    expect(inst.router.getCurrent()).toBe("learn");
    top("library").click();
    expect(inst.router.getCurrent()).toBe("reference");
  });

  it.each([
    ["learn", "g4-intervals", "learn"], ["aural", "g4-aural-time", "learn"],
    ["reference", "keys", "library"], ["explore", "circle-of-fifths", "library"],
  ])("a link to #%s/%s keeps the strip, and its tab leads back to the whole page", (view, id, section) => {
    inst.router.navigate(view, id);
    expect(current()).toEqual([section, view]);
    tab(view).click();
    expect(window.location.hash).toBe(`#${view}`);
  });

  it("a lesson's Back button returns to its own side", () => {
    [["learn", "g4-intervals"], ["aural", "g4-aural-time"]].forEach(([view, id]) => {
      inst.router.navigate(view, id);
      buttonByText(/^← Back$/).click();
      expect(window.location.hash).toBe(`#${view}`);
    });
  });
});

describe("nav - automatic grade marker", () => {
  const select = () => document.getElementById("grade-select");
  const isMarked = () => select().closest(".grade-select").classList.contains("is-auto");

  it("shows in the theory grade while automatic grading is on, and says so", () => {
    expect(isMarked()).toBe(true);
    expect(select().getAttribute("aria-label")).toMatch(/adjusts automatically/);
    expect(select().closest(".grade-select").title).toMatch(/moves up or down with your theory results/);
  });

  it("goes when the setting is turned off", () => {
    const toggle = document.getElementById("auto-grade-toggle");
    toggle.checked = false;
    toggle.dispatchEvent(new window.Event("change"));
    expect(isMarked()).toBe(false);
    expect(select().getAttribute("aria-label")).toBe("Your theory grade");
  });

  it("is absent for a learner who turned automatic grading off", () => {
    boot({ autoGrade: false });
    expect(isMarked()).toBe(false);
  });
});

describe("nav - grade control before a grade is chosen", () => {
  it("stays hidden through onboarding and appears once a grade is picked", () => {
    boot({ gradeChosen: false });
    const control = document.querySelector("header .grade-select");
    expect(control.hidden).toBe(true);
    main().querySelector('.grade-picker button[aria-label="Grade 3"]').click();
    expect(control.hidden).toBe(false);
    expect(document.getElementById("grade-select").value).toBe("3");
  });
});

describe("nav - separate theory and aural grades", () => {
  const unitAt = (curriculum, grade) => {
    const { content, session, topics } = globalThis.MTT;
    return session.scheduleUnits(topics.list(content, { curriculum }).filter((t) => t.grade === grade))[0];
  };
  const change = (id) => {
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    chooseInHeader(2, id);
    const asked = ask.mock.calls.length > 0;
    ask.mockRestore();
    return asked;
  };

  it.each([
    ["theory session", { curriculum: "written" }, "grade-select"],
    ["aural session", { curriculum: "aural" }, "aural-grade-select"],
    ["theory drill", () => ({ single: unitAt("written", 4) }), "grade-select"],
    ["aural drill", () => ({ single: unitAt("aural", 4) }), "aural-grade-select"],
  ])("a %s is ended only by a change of its own subject's grade", (_name, arg, own) => {
    boot({ auralGrade: 3 });
    inst.router.navigate("quiz", typeof arg === "function" ? arg() : arg);
    const view = main().firstElementChild;
    const other = own === "grade-select" ? "aural-grade-select" : "grade-select";
    expect(change(other)).toBe(false);
    expect(document.getElementById(other).value).toBe("2");
    expect(change(own)).toBe(true);
    expect(document.getElementById(own).value).not.toBe("2");
    expect(main().firstElementChild).toBe(view);
  });

  it("the summary of a resumed aural drill answers to the aural grade", () => {
    inst.router.navigate("quiz", { single: unitAt("aural", 4) });
    inst.router.navigate("home");
    buttonByText(/^Resume$/).click();
    finishSession();
    const summary = main().firstElementChild;
    chooseInHeader(2);
    expect(main().firstElementChild).toBe(summary);
    chooseInHeader(3, "aural-grade-select");
    expect(document.querySelector(".topic-label")).toBeTruthy();
  });

  it.each(["grade-select", "aural-grade-select"])("a level check goes on after a change in #%s", (id) => {
    inst.router.navigate("placement");
    const view = main().firstElementChild;
    chooseInHeader(2, id);
    expect(main().firstElementChild).toBe(view);
  });

  it("each page follows its own subject's grade", () => {
    boot({ grade: 5, auralGrade: 2 });
    const current = () => main().querySelector('[data-curriculum-grade][aria-pressed="true"]').dataset.curriculumGrade;
    inst.router.navigate("learn");
    expect(current()).toBe("5");
    inst.router.navigate("aural");
    expect(current()).toBe("2");
    inst.router.navigate("aural-test");
    expect(main().querySelector(".mock-grades [aria-pressed=true]").textContent).toBe("2");
    inst.router.navigate("home");
    expect(main().querySelector('[data-practice="written"]').textContent).toMatch(/Grades 1 to 5/);
    expect(main().querySelector('[data-practice="aural"]').textContent).toMatch(/Grades 1 to 2/);
  });
});

describe("nav - pages say things once", () => {
  const { content, curriculum, topics } = globalThis.MTT;

  it("puts no small label above a tab's heading or sections", () => {
    ["home", "learn", "aural", "exams", "mock", "aural-test", "progress", "data", "teach"].forEach((route) => {
      inst.router.navigate(route);
      expect(main().querySelectorAll(".eyebrow"), route).toHaveLength(0);
    });
  });

  it("gives every topic card a title, one status, a whole sentence and its buttons", () => {
    ["learn", "aural"].forEach((route) => {
      inst.router.navigate(route);
      main().querySelectorAll("[data-curriculum-grade]").forEach((grade) => {
        grade.click();
        const cards = [...main().querySelectorAll(".curriculum-topic-card")];
        expect(cards.length).toBeGreaterThan(0);
        cards.forEach((card) => {
          const { curriculumTopic: id } = card.dataset;
          expect(card.querySelector("h3").textContent, id).toMatch(/^[^a-z]/);
          expect(card.querySelectorAll(".curriculum-progress"), id).toHaveLength(1);
          const { objectives = [] } = topics.find(content, id, { curriculum: route === "aural" ? "aural" : "written" });
          const extra = objectives.length > 0 && objectives.every((o) => curriculum.isEnrichment(o.id));
          expect(card.querySelectorAll(".extra-pill"), id).toHaveLength(extra ? 1 : 0);
          expect(card.querySelector(".why").textContent, id).toMatch(/[.!?]$/);
          expect(card.querySelector(".curriculum-card-grade"), id).toBeNull();
          const status = card.querySelector(".pill").textContent;
          const skill = card.querySelector(".curriculum-card-skill");
          if (skill) expect(skill.textContent, id).not.toContain(status);
        });
      });
    });
  });
});

describe("nav - home dashboard", () => {
  it("prompts for the exams rather than repeating the tabs", () => {
    expect(homeCards().map((b) => b.querySelector("h3").textContent)).toEqual(["Mock papers", "Aural tests"]);
    expect(homeCards()[0].textContent).toMatch(/Try a mock paper/);
    homeCards()[0].click();
    expect(inst.router.getCurrent()).toBe("mock");
  });

  it("offers a learner a mock paper for their own grade, up to the last", () => {
    inst.store.chooseGrade(8);
    inst.router.navigate("home", undefined, { force: true });
    homeCards()[0].click();
    expect(document.querySelector(".mock-grades [aria-pressed=true]").textContent).toBe("8");
  });

  it("shows the last mock paper result once there is one", () => {
    finishMock();
    inst.router.navigate("home", undefined, { force: true });
    expect(homeCards()[0].textContent).toMatch(/Last result: Grade 4: 80%/);
  });

  it("offers Your data, and Progress offers the level check", () => {
    inst.router.navigate("progress");
    buttonByText(/^Check my level$/).click();
    expect(inst.router.getCurrent()).toBe("placement");
    inst.router.navigate("home");
    buttonByText(/^Your data$/).click();
    expect(inst.router.getCurrent()).toBe("data");
  });
});
