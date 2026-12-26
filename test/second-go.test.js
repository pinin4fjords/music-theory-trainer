import { describe, expect, it } from "vitest";

const { content, itemMemory, notation, practiceItems, rng, secondGo, session, srs } = globalThis.MTT;

const NOW = new Date(2026, 0, 5, 19).getTime();
const units = session.scheduleUnits(["written", "aural"].flatMap((curriculum) => session.quizableTopics(content, curriculum)))
  .filter((unit) => unit.scheduledObjectiveId);
const lists = units.filter((unit) => practiceItems.isMemorised(session.cardKey(unit)));
const isTrueOrFalse = (q) => /^(True|False)$/.test(q.answer);
const labelsOf = (q) => practiceItems.of(q);

const filler = (n) => ({
  topic: { id: `filler-${n}`, grade: 1, title: "Filler" },
  q: { prompt: `Filler ${n}?`, choices: ["one", "two"], answer: "one", explanation: "", meta: { objectiveId: `filler.${n}` } },
});
const card = (box, extra) => ({ ...srs.defaultCard(), box, seen: 3, correct: 3, streak: 3, evidence: 3, lastSeen: NOW - srs.DAY, dueAt: NOW + srs.DAY, ...extra });
// A session that opens with `pick`, then questions on known skills that aren't due.
function sessionAfter(pick, length = 10) {
  const list = [pick, ...Array.from({ length: length - 1 }, (_, i) => filler(i + 1))];
  const srsMap = Object.fromEntries(list.slice(1).map(({ q }) => [q.meta.objectiveId, card(2)]));
  return { list, srsMap };
}
const plan = ({ list, srsMap }, at = 0, seed = 1) => secondGo.plan(list, at, { srsMap, now: NOW, rng: rng.create(seed) });
const drawFrom = (unit, seed) => ({ topic: unit, q: session.generate(unit, rng.create(seed)) });
const terms = units.find((unit) => session.cardKey(unit) === "terminology.terms.g2");
const missedTerm = drawFrom(terms, "what does");

describe("a second go at a missed item", () => {
  it.each(lists.map((unit) => [session.cardKey(unit), unit]))("%s: asks the same item, as its feedback explained it", (id, unit) => {
    let given = 0;
    for (let seed = 0; seed < 12; seed++) {
      const pick = drawFrom(unit, `${id}-${seed}`);
      const planned = plan(sessionAfter(pick), 0, seed);
      if (!planned) {
        expect(isTrueOrFalse(pick.q), pick.q.prompt).toBe(true);
        continue;
      }
      given++;
      const { q, secondGo: marked } = planned.pick;
      expect(marked).toBe(true);
      expect(q.meta.objectiveId).toBe(id);
      expect(labelsOf(q).some((label) => labelsOf(pick.q).includes(label))).toBe(true);
      expect(isTrueOrFalse(q)).toBe(false);
      const answer = notation.plainText(q.answer, true).toLowerCase();
      const shown = notation.plainText([pick.q.prompt, pick.q.answer, pick.q.explanation].join(" "), true).toLowerCase();
      expect(shown).toContain(answer);
    }
    expect(given).toBeGreaterThan(5);
  });

  it("is never given for a skill that applies a rule", () => {
    const rules = units.filter((unit) => !practiceItems.isMemorised(session.cardKey(unit)));
    expect(rules.length).toBeGreaterThan(100);
    rules.forEach((unit) => {
      const pick = { topic: unit, q: { ...filler(0).q, meta: { objectiveId: session.cardKey(unit) } } };
      expect(plan(sessionAfter(pick)), session.cardKey(unit)).toBeNull();
    });
  });

  it("uses another form of question where there is one", () => {
    const forms = Array.from({ length: 20 }, (_, i) => drawFrom(terms, `form-${i}`)).filter(({ q }) => /^(What does|Which term means)/.test(notation.plainText(q.prompt)));
    expect(forms.length).toBeGreaterThan(5);
    const changed = forms.filter((pick) => practiceItems.formOf(plan(sessionAfter(pick)).pick.q) !== practiceItems.formOf(pick.q));
    expect(changed.length / forms.length).toBeGreaterThan(0.8);
  });
});

describe("the place a second go takes", () => {
  it("has three questions before it, so a session of five has one only after its first question", () => {
    const five = sessionAfter(missedTerm, 5);
    expect(plan(five).at).toBe(4);
    [five.list[0], five.list[1]] = [five.list[1], five.list[0]];
    five.srsMap["filler.1"] = card(2);
    expect(plan(five, 1)).toBeNull();
  });

  it("is a skill not due, before the due one in the highest box", () => {
    const s = sessionAfter(missedTerm);
    for (let i = 1; i < 10; i++) s.srsMap[`filler.${i}`] = card(i === 7 ? 4 : 3, { dueAt: NOW - 1 });
    expect(plan(s).at).toBe(7);
    s.srsMap["filler.9"] = card(1);
    expect(plan(s).at).toBe(9);
  });

  it("is never a new or missed skill, a stretch question or an item not met or last missed", () => {
    const s = sessionAfter(missedTerm, 6);
    const spare = s.srsMap["filler.5"];
    s.srsMap["filler.4"] = card(1, { streak: 0, dueAt: NOW - 1 });
    expect(plan(s).at).toBe(5);
    delete s.srsMap["filler.5"];
    expect(plan(s)).toBeNull();
    s.srsMap["filler.5"] = spare;
    s.list[5].stretch = true;
    expect(plan(s)).toBeNull();

    const key = units.find((unit) => session.cardKey(unit) === "keys.signature.g1");
    const id = session.cardKey(key);
    s.list[5] = drawFrom(key, 1);
    const stamped = (stamp) => { s.srsMap[id] = card(3, { items: Object.fromEntries(labelsOf(s.list[5].q).map((label) => [label, stamp])) }); };
    stamped(5);
    expect(itemMemory.progress(s.srsMap, id).unmet).not.toHaveLength(0);
    expect(plan(s).at).toBe(5);
    stamped(-5);
    expect(plan(s)).toBeNull();
    s.srsMap[id] = card(3);
    expect(plan(s)).toBeNull();
  });

  it("does not follow a question that gives the answer", () => {
    const s = sessionAfter(missedTerm);
    s.list[2].q.explanation = missedTerm.q.explanation;
    expect(plan(s)).toBeNull();
    s.list[2].q.explanation = "";
    s.list[7].q.explanation = missedTerm.q.explanation;
    expect([4, 5, 6, 7]).toContain(plan(s).at);
  });

  it("is not needed when the item comes up again anyway", () => {
    const s = sessionAfter(missedTerm);
    s.list[8] = missedTerm;
    expect(plan(s)).toBeNull();
  });
});

describe("how many second goes a session has", () => {
  it.each([[5, 1], [10, 1], [20, 2]])("%i questions: at most %i, and none for a second go", (length, most) => {
    const s = sessionAfter(missedTerm, length);
    let given = 0;
    for (let at = 0; at < length; at++) {
      const wasSecondGo = s.list[at].secondGo;
      if (!wasSecondGo && at) {
        const next = drawFrom(terms, `many-${at}`);
        if (s.list.some(({ q }) => labelsOf(q).some((label) => labelsOf(next.q).includes(label)))) continue;
        s.list[at] = next;
      }
      const planned = plan(s, at);
      if (!planned) continue;
      expect(wasSecondGo).toBeFalsy();
      s.list[planned.at] = planned.pick;
      given++;
    }
    expect(given).toBe(most);
    expect(s.list).toHaveLength(length);
  });
});
