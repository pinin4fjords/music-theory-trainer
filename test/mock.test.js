import { describe, it, expect, vi } from "vitest";
import extractGen from "../src/content/generators/extract.js";
import questionScope from "../src/core/question-scope.js";
import staffCredit from "../src/staff-credit.js";

const { stavesOf } = questionScope;

const { mock, content, notation, session, storage, state, quizResume, rng } = globalThis.MTT;
const ENRICHMENT = globalThis.MTT.curriculum.ENRICHMENT_FAMILIES;

const fakeStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const GRADES = [1, 2, 3, 4, 5];
const WRITTEN_GRADES = [6, 7, 8];
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const sig = (p) => p.items.map((i) => i.objectiveId + "¦" + i.q.prompt);
const extractOf = (p) => p.items[p.items.length - 1];
const claimed = (p) => new Set(extractOf(p).q.extract.parts.map((x) => mock.partTopic(x.kind)).filter(Boolean));
const sum = (list) => list.reduce((a, b) => a + b, 0);
const allRight = (p) => p.items.map((item) => ({ earned: item.marks, picks: mock.answersOf(item.q) }));

const gradeUnits = (grade) => session.scheduleUnits(session.quizableTopics(content).filter((t) => t.grade === grade))
  .filter((u) => !ENRICHMENT.includes(u.scheduledObjectiveId) && !u.scheduledObjectiveId.startsWith("analysis."));

const inPartsUnit = (u) => {
  const { buildTask } = u.questions.forObjective(u.scheduledObjectiveId, rng.create(1));
  return !!buildTask && staffCredit.inParts(buildTask);
};

// What the page shows, read from the questions themselves rather than their meta.
const text = (html) => notation.plainText(html || "", true);
const wordsOf = (q) => [q.prompt].concat(q.extract ? q.extract.parts.flatMap((x) => [x.prompt, x.answer]) : q.answer).map(text).join(" ");
const KEY = "[A-G][♯♭]? (?:major|minor)";
const SCALE_KEY = /([A-G][♯♭]?) (?:natural |harmonic |melodic )?(major|minor)/;

// The key whose signature a question asks for, or null.
function signatureAsked(q) {
  if (q.extract) return (q.extract.parts.find((x) => x.kind === "key") && q.meta.about.find((x) => new RegExp(`^${KEY}$`).test(x))) || null;
  const words = text(q.prompt);
  if (/key has this key signature/.test(words)) return q.answer;
  const asks = new RegExp(`(?:key signature of|should be in) (${KEY})`).exec(words);
  return asks && asks[1];
}

const keyIn = (words) => { const m = SCALE_KEY.exec(words); return m && `${m[1]} ${m[2]}`; };
// The key whose scale or tonic triad a question asks for, or null.
function notesAsked(q) {
  const words = text(q.prompt);
  return /^Write one octave of the|(?:gaps|wrong) in this scale|correctly written scale|^Build the tonic triad|^Which three notes form/.test(words) ? keyIn(words) : null;
}
// The key whose scale a question prints in full, or null.
function scaleShown(q) {
  const words = text(q.prompt);
  return /^Which pairs|^True or false\? This is the scale of|which form is this/.test(words) ? keyIn(words) : null;
}

// The key whose sharps or flats a question leaves the learner to write, or null.
function signsAsked(q) {
  if (!q.buildTask) return null;
  const [, key] = new RegExp(`^(?:In|The key is) (${KEY})[,.] (?:w|W)rite`).exec(text(q.prompt)) || [];
  return key || notesAsked(q);
}
// The keys whose sharps or flats a question shows, all or most of them.
function signsShown(q) {
  const words = text(q.prompt);
  return signaturesShown(q).concat(/(?:gaps|wrong) in this scale|correctly written scale|^In .* which triad is this/.test(words) ? keyIn(words) : []);
}

// The keys whose signature a question shows: named beside one, or written out in a scale.
function signaturesShown(q) {
  const words = wordsOf(q);
  const printed = [...stavesOf(q), q.buildTask || {}].some((stave) => stave.keySignature) || /^Which is the correctly written key signature/.test(words);
  return (printed ? words.match(new RegExp(KEY, "g")) || [] : []).concat(scaleShown(q) || []);
}

describe("mock blueprint", () => {
  // Qualification specification: section titles p. 26, marks and bands p. 25, timing p. 10.
  const LOWER = [["Rhythm", 15], ["Pitch and transposition", 15], ["Keys and scales", 15], ["Intervals", 10],
    ["Tonic triads", 10], ["Terms and signs", 5], ["Music in context", 5]];
  const UPPER = [["Rhythm", 10], ["Pitch and transposition", 10], ["Keys and scales", 15], ["Intervals", 10],
    ["Triads and chords", 10], ["Terms, signs and instruments", 10], ["Music in context", 10]];

  it.each([[1, LOWER, 90], [2, LOWER, 90], [3, LOWER, 90], [4, UPPER, 120], [5, UPPER, 120]])(
    "Grade %i matches the specification", (grade, sections, minutes) => {
      const plan = mock.BLUEPRINT[grade];
      expect(plan.sections.map((s) => [s.title, s.marks])).toEqual(sections);
      expect(sum(plan.sections.map((s) => s.marks))).toBe(75);
      expect(mock.totalOf(grade)).toBe(75);
      expect(plan.minutes).toBe(minutes);
      expect(plan.sections[plan.sections.length - 1].id).toBe(mock.EXTRACT);
      expect(plan.bands.map((b) => [b.name, b.min, b.max])).toEqual([
        ["Distinction", 65, 75], ["Merit", 60, 64], ["Pass", 50, 59], ["Below Pass", 0, 49],
      ]);
    });

  it("bands a total at every boundary", () => {
    const at = (n) => mock.bandOf(3, n).name;
    expect([75, 65, 64, 60, 59, 50, 49, 0].map(at))
      .toEqual(["Distinction", "Distinction", "Merit", "Merit", "Pass", "Pass", "Below Pass", "Below Pass"]);
  });

  it("names only question families and extract part kinds that exist, and classifies every part kind", () => {
    const units = session.scheduleUnits(session.quizableTopics(content));
    const families = new Set(units.map((u) => u.scheduledObjectiveId));
    const kinds = new Set();
    units.filter((u) => u.scheduledObjectiveId.startsWith("analysis.extract.")).forEach((u) => {
      for (let seed = 0; seed < 300; seed++) {
        u.questions.forObjective(u.scheduledObjectiveId, rng.create(seed)).extract.parts.forEach((x) => kinds.add(x.kind));
      }
    });
    const listed = Object.values(mock.TOPICS).flatMap((t) => t.parts).concat(mock.CONTEXT_PARTS);
    Object.values(mock.TOPICS).flatMap((t) => t.families).forEach((id) => expect(families.has(id), id).toBe(true));
    expect([...listed].sort()).toEqual([...kinds].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
});

describe("mock papers", () => {
  it("cover every grade", () => {
    expect(mock.grades(content)).toEqual([...GRADES, ...WRITTEN_GRADES]);
  });

  it("rebuild the same paper from the same seed", () => {
    GRADES.forEach((g) => {
      expect(sig(mock.paper(content, g, 99))).toEqual(sig(mock.paper(content, g, 99)));
      expect(sig(mock.paper(content, g, 99))).not.toEqual(sig(mock.paper(content, g, 100)));
    });
  });

  describe.each(GRADES)("Grade %i", (grade) => {
    const plan = mock.BLUEPRINT[grade];
    const papers = SEEDS.map((seed) => mock.paper(content, grade, seed));
    const units = gradeUnits(grade);
    const freeTopics = (p, sectionId) => new Set(units.filter((u) => u.scheduledObjective.strand === sectionId)
      .map((u) => mock.topicOf(u.scheduledObjectiveId)).filter((t) => !claimed(p).has(t)));

    it("asks every section in blueprint order, then one extract set", () => {
      const order = plan.sections.map((s) => s.id);
      papers.forEach((p) => {
        const sections = p.items.map((i) => i.section);
        expect(sections[sections.length - 1]).toBe(mock.EXTRACT);
        expect(sections.filter((s) => s === mock.EXTRACT)).toHaveLength(1);
        expect(extractOf(p).q.extract.parts.length).toBeGreaterThan(1);
        expect(sections.map((s) => order.indexOf(s))).toEqual(sections.map((s) => order.indexOf(s)).sort((a, b) => a - b));
        order.forEach((s) => expect(sections, s).toContain(s));
      });
    });

    it("gives five marks only to a question that can earn some of them, and one to any other", () => {
      papers.forEach((p) => {
        p.items.filter((i) => i.section !== mock.EXTRACT).forEach((i) => {
          // Grade 1 has only four tonic triads to ask about, so fewer questions share their place's marks.
          if (grade === 1 && i.section === "harmony" && i.marks === 1) expect(i.value).toBeLessThanOrEqual(2.5);
          else expect(i.value, i.objectiveId).toBe(i.marks);
          expect(i.marks, i.objectiveId).toBe(i.q.extract || (i.q.buildTask && staffCredit.inParts(i.q.buildTask)) ? 5 : 1);
        });
        expect(p.items.filter((i) => i.section === "terminology")).toHaveLength(grade >= 4 ? 10 : 5);
        const extract = extractOf(p);
        const sectionMarks = plan.sections.find((s) => s.id === mock.EXTRACT).marks;
        expect(extract.marks).toBe(extractGen.SECTION[grade].formats.length);
        expect(extract.marks).toBe(grade >= 4 ? 10 : 5);
        expect(extract.value).toBe(sectionMarks);
        expect(mock.screens(p).filter((x) => x.item === p.items.length - 1)).toHaveLength(extract.marks);
      });
    });

    it("tests nothing twice in the terms section, by term, sign or meaning", () => {
      const plain = (html) => html.toLowerCase().replace(/<[^>]+>/g, "");
      papers.forEach((p) => {
        const asked = p.items.filter((i) => i.section === "terminology").map((i) => i.q);
        const subjects = asked.flatMap((q) => [...new Set(q.meta.about)]);
        expect(new Set(subjects).size).toBe(subjects.length);
        const answers = asked.map((q) => plain(q.answer));
        asked.forEach((q, k) => {
          const named = /^(?:which term means|what does) (.+?)(?: \([^)]*\.\) mean)?\?$/.exec(plain(q.prompt));
          if (named) answers.forEach((a, m) => { if (m !== k) expect(a, `seed ${p.seed}`).not.toBe(named[1]); });
        });
      });
    });

    it("never prints the scale, interval or triad that a staff question asks for", () => {
      const names = (notes) => notes.map((n) => `${n.letter}${n.accidental}`).join(" ");
      const sorted = (notes) => names(notes).split(" ").sort().join(" ");
      papers.forEach((p) => {
        const columns = p.items.filter((i) => !i.q.buildTask).flatMap(({ q }) => stavesOf(q)).map((stave) => stave.notes || []);
        const rows = columns.map((cols) => names(cols.flat().filter((n) => n.letter)));
        const chords = columns.flatMap((cols) => cols.filter(Array.isArray)).map(sorted);
        p.items.filter((i) => i.q.buildTask).forEach(({ q: { buildTask: { target } }, objectiveId }) => {
          const at = `seed ${p.seed} ${objectiveId}`;
          if (/^(keys\.scale|intervals)\./.test(objectiveId)) {
            const ways = target.length > 2 ? [target, target.slice().reverse()] : [target];
            ways.forEach((notes) => expect(rows, at).not.toContain(names(notes)));
          }
          if (objectiveId.startsWith("harmony.")) expect(chords, at).not.toContain(sorted(target));
        });
      });
    });

    it.each([
      ["the signature of a key that another question asks about", signatureAsked, signaturesShown],
      ["the scale that another question's scale or tonic triad comes from", notesAsked, (q) => [scaleShown(q)]],
      ["the sharps or flats that another question leaves to be written", signsAsked, signsShown],
    ])("never shows %s", (_, asks, shows) => {
      let asked = 0;
      papers.forEach((p) => p.items.forEach((item) => {
        const key = asks(item.q);
        if (!key) return;
        asked++;
        const giving = p.items.filter((i) => i !== item && shows(i.q).includes(key)).map((i) => text(i.q.prompt));
        expect(giving, `seed ${p.seed}: ${key}, ${text(item.q.prompt)}`).toEqual([]);
      }));
      expect(asked).toBeGreaterThan(papers.length / 8);
    });

    it("never shows the place of a note to be written in a question about its sign", () => {
      papers.forEach((p) => p.items.forEach((item) => {
        const [, letter] = /^Make the last note ([A-G])/.exec(text(item.q.prompt)) || [];
        if (!letter) return;
        const written = new RegExp(`^(?:Build the note|Write) ${letter}[♯♭]? on the ${item.q.buildTask.clef} `);
        expect(p.items.map((i) => text(i.q.prompt)).filter((x) => written.test(x)), `seed ${p.seed}: ${letter}`).toEqual([]);
      }));
    });

    it("never prints and names a note that another question asks to be written", () => {
      papers.forEach((p) => p.items.forEach((item) => {
        const [, name, clef] = /^(?:Build the note|Write) ([A-G][♯♭]?) on the (\w+) (?:clef|staff)/.exec(text(item.q.prompt)) || [];
        if (!name) return;
        const giving = p.items.filter((i) => i !== item && new RegExp(`from ${name} up to|up to ${name}(?![♯♭])|is ${name}\\?|, ${name}\\)`).test(text(i.q.prompt))
          && stavesOf(i.q).some((stave) => (stave.clef || "treble") === clef)).map((i) => text(i.q.prompt));
        expect(giving, `seed ${p.seed}: ${name}`).toEqual([]);
      }));
    });

    it("asks for a tonic triad, an enharmonic or a silent bar's rest once", () => {
      const subjects = {
        "tonic triad": /tonic triad of ([A-G][♯♭]? \w+)/,
        enharmonic: /(?:^Rewrite|equivalent\) as) ([A-G][♯♭𝄪𝄫]*)/u,
        "silent bar": /\bbar\b.* (?:is silent|last\?)/i,
      };
      papers.forEach((p) => Object.entries(subjects).forEach(([subject, pattern]) => {
        const found = p.items.map((i) => pattern.exec(text(i.q.prompt))).filter(Boolean).map((m) => m[1] || subject);
        const times = found.map((x) => found.filter((y) => y === x).length);
        // A Grade 1 paper can use up its four keys elsewhere.
        const most = subject === "tonic triad" && grade === 1 ? 2 : 1;
        expect(Math.max(0, ...times), `seed ${p.seed}: ${found}`).toBeLessThanOrEqual(most);
      }));
    });

    it("never asks about a triad that is also to be written", () => {
      papers.forEach((p) => {
        const harmony = p.items.filter((i) => i.section === "harmony");
        harmony.filter((i) => i.q.buildTask).forEach((written) => {
          const others = harmony.filter((i) => i !== written).flatMap((i) => i.q.meta.about || []);
          expect(others, `seed ${p.seed}`).not.toContain(written.q.meta.about[0]);
        });
      });
    });

    it("asks a section on enough topics to ask about each only a few times, sharing the extract's only when short", () => {
      plan.sections.filter((s) => s.id !== mock.EXTRACT && !s.set).forEach((s) => {
        const pool = new Set(units.filter((u) => u.scheduledObjective.strand === s.id).map((u) => mock.topicOf(u.scheduledObjectiveId)));
        const wanted = Math.min(Math.ceil(s.marks / mock.MOST_ALIKE), pool.size);
        papers.forEach((p) => {
          const own = [...pool].filter((t) => !claimed(p).has(t)).length;
          const asked = p.items.filter((i) => i.section === s.id);
          const topics = new Set(asked.map((i) => mock.topicOf(i.objectiveId)));
          const shared = [...topics].filter((t) => claimed(p).has(t)).length;
          expect(shared, s.id).toBeLessThanOrEqual(Math.max(0, wanted - own));
          const quick = asked.filter((i) => i.marks === 1).map((i) => mock.topicOf(i.objectiveId));
          const quickPool = new Set(units.filter((u) => u.scheduledObjective.strand === s.id && !inPartsUnit(u)).map((u) => mock.topicOf(u.scheduledObjectiveId)));
          const ownQuick = [...quickPool].filter((t) => !claimed(p).has(t)).length;
          expect(new Set(quick).size, s.id).toBeGreaterThanOrEqual(Math.min(Math.ceil(quick.length / mock.MOST_ALIKE), ownQuick));
        });
      });
    });

    it("asks about every kind of term and sign, and none of them too often", () => {
      const kinds = new Set(units.filter((u) => u.scheduledObjective.strand === "terminology").map((u) => mock.topicOf(u.scheduledObjectiveId)));
      const most = Math.max(mock.MOST_ALIKE, Math.ceil(plan.sections.find((s) => s.id === "terminology").marks / kinds.size));
      papers.forEach((p) => {
        const asked = p.items.filter((i) => i.section === "terminology").map((i) => mock.topicOf(i.objectiveId));
        kinds.forEach((kind) => {
          const n = asked.filter((t) => t === kind).length;
          expect(n, `seed ${p.seed}: ${kind}`).toBeGreaterThan(0);
          expect(n, `seed ${p.seed}: ${kind}`).toBeLessThanOrEqual(most);
        });
      });
    });

    it("keeps each topic to one section, and never repeats a question", () => {
      const own = new Set(units.map((u) => u.scheduledObjectiveId));
      papers.forEach((p) => {
        const asked = p.items.filter((i) => i.section !== mock.EXTRACT);
        const sectionOf = new Map();
        asked.forEach((i) => {
          const t = mock.topicOf(i.objectiveId);
          expect(sectionOf.get(t) || i.section, t).toBe(i.section);
          sectionOf.set(t, i.section);
          expect(own.has(i.objectiveId)).toBe(true);
          expect(ENRICHMENT).not.toContain(i.objectiveId);
        });
        const sigs = p.items.map((i) => i.q.answer + "¦" + i.q.prompt);
        expect(new Set(sigs).size).toBe(sigs.length);
      });
    });

    it("asks for a written rhythm, beamed or barred, in every paper, beside quick questions", () => {
      papers.forEach((p) => {
        const rhythm = p.items.filter((i) => i.section === "rhythm");
        expect(rhythm.some((i) => /beaming|barlines/.test(i.objectiveId)), `seed ${p.seed}`).toBe(true);
        expect(rhythm.filter((i) => i.marks === 1).length, `seed ${p.seed}`).toBeGreaterThanOrEqual(5);
      });
    });

    it.skipIf(grade === 1)("asks about each chord only once", () => {
      papers.forEach((p) => {
        const chords = p.items.filter((i) => i.section === "harmony").flatMap((i) => i.q.meta.about || []);
        expect(new Set(chords).size, `seed ${p.seed}: ${chords}`).toBe(chords.length);
      });
    });

    it("stores every question of a paper", () => {
      papers.forEach((p) => {
        const rec = mock.record(p, allRight(p), { startedAt: 1, finishedAt: 2, limitMin: 0 });
        const stored = storage.normalizeMock(rec);
        expect(stored.items).toHaveLength(p.items.length);
        expect(mock.tally(grade, stored.items).earned).toBe(75);
      });
    });

    it("asks a section's free topics before repeating any of them", () => {
      papers.forEach((p) => {
        plan.sections.filter((s) => s.id !== mock.EXTRACT && !s.set).forEach((s) => {
          const inSection = p.items.filter((i) => i.section === s.id);
          const quick = inSection.filter((i) => i.marks === 1).map((i) => mock.topicOf(i.objectiveId));
          const inParts = new Set(inSection.filter((i) => i.marks > 1).map((i) => mock.topicOf(i.objectiveId)));
          expect(inParts.size, s.id).toBe(inSection.length - quick.length);
          const free = [...freeTopics(p, s.id)].filter((t) => units.some((u) => mock.topicOf(u.scheduledObjectiveId) === t && !inPartsUnit(u)));
          expect(new Set(quick).size, `seed ${p.seed}: ${s.id}`).toBeGreaterThanOrEqual(Math.min(quick.length, free.length));
        });
      });
    });

    it("mixes staff-writing and choice questions within a section that can", () => {
      papers.forEach((p) => {
        plan.sections.forEach((s) => {
          const pool = units.filter((u) => u.scheduledObjective.strand === s.id && !claimed(p).has(mock.topicOf(u.scheduledObjectiveId)));
          const asked = p.items.filter((i) => i.section === s.id);
          if (s.set || new Set(pool.map((u) => session.answersOnStaff(u))).size < 2 || asked.length < 2) return;
          expect(new Set(asked.map((i) => !!i.q.buildTask)).size).toBe(2);
        });
      });
    });

    it("shares each section's real marks between its questions", () => {
      papers.forEach((p) => {
        plan.sections.forEach((s) => {
          const inSection = p.items.filter((i) => i.section === s.id);
          expect(sum(inSection.map((i) => i.value))).toBeCloseTo(s.marks, 9);
        });
        expect(mock.score(p, allRight(p))).toMatchObject({ earned: 75, marks: 75, band: "Distinction" });
        expect(mock.score(p, [])).toMatchObject({ earned: 0, marks: 75, band: "Below Pass" });
      });
    });
  });

  it("give a section's set its first place, and the rest to staff-writing or one-mark questions", () => {
    const { set, marks } = mock.BLUEPRINT[5].sections.find((s) => s.id === "harmony");
    const others = new Set();
    SEEDS.forEach((seed) => {
      const p = mock.paper(content, 5, seed);
      const [first, ...rest] = p.items.filter((i) => i.section === "harmony");
      expect(first).toMatchObject({ objectiveId: set, marks: 5, value: 5 });
      expect(sum(rest.map((i) => i.value))).toBe(marks - 5);
      const topics = rest.map((i) => mock.topicOf(i.objectiveId));
      expect(topics).not.toContain(mock.topicOf(set));
      topics.forEach((t) => expect(topics.filter((x) => x === t).length).toBeLessThanOrEqual(mock.MOST_ALIKE));
      others.add(rest.some((i) => i.q.buildTask) ? "staff" : "choice");
    });
    expect(others).toEqual(new Set(["staff", "choice"]));
  });

  it("shares a topic with the extract when it claims all of a section's", () => {
    const forced = (questions) => Object.assign((r) => questions(r), {
      forObjective(id, r) {
        const q = questions.forObjective(id, r);
        const [a, b, ...rest] = q.extract.parts;
        return { ...q, extract: { parts: [{ ...a, kind: "tempo" }, { ...b, kind: "articulation" }, ...rest] } };
      },
    });
    const fake = Object.assign({}, content, {
      grades: content.grades.map((g) => (g.grade !== 1 ? g : Object.assign({}, g, {
        topics: g.topics.map((t) => (t.id === "g1-melody" ? Object.assign({}, t, { questions: forced(t.questions) }) : t)),
      }))),
    });
    SEEDS.slice(0, 10).forEach((seed) => {
      const p = mock.paper(fake, 1, seed);
      const terms = p.items.filter((i) => i.section === "terminology");
      expect(terms).toHaveLength(5);
      terms.forEach((i) => expect(i.value).toBe(1));
      expect(extractOf(p).marks).toBe(5);
    });
  });
});

// Qualification specification: the questions pp. 14-15, marks and bands p. 25, timing p. 11.
describe("mock papers for Grades 6 to 8", () => {
  const SEEDS_HERE = SEEDS.slice(0, 25);
  const shown = (q) => text(q.prompt);

  it.each(WRITTEN_GRADES)("Grade %i matches the specification", (grade) => {
    const plan = mock.BLUEPRINT[grade];
    expect(plan.sections.map((s) => s.marks)).toEqual([15, 15, 20, 25, 25]);
    expect(plan.minutes).toBe(180);
    expect(mock.totalOf(grade)).toBe(100);
    expect(plan.bands.map((b) => [b.name, b.min, b.max])).toEqual([
      ["Distinction", 90, 100], ["Merit", 80, 89], ["Pass", 66, 79], ["Below Pass", 0, 65],
    ]);
  });

  it("place every question family of these grades once, or set it aside as practice", () => {
    const families = WRITTEN_GRADES.flatMap((g) => gradeUnits(g).map((u) => u.scheduledObjectiveId));
    const placed = [
      ...WRITTEN_GRADES.flatMap((g) => mock.BLUEPRINT[g].sections.map((s) => s.write).filter(Boolean)),
      ...Object.values(mock.SCORE_TOPICS).flatMap((topics) => Object.values(topics).flat()),
      // Steps towards what the writing questions ask for whole.
      "harmony.figured-bass.positions", "harmony.figured-bass.in-key", "harmony.dominant-seventh.positions", "harmony.figured-bass.suspensions", "harmony.figured-bass.g7",
      "harmony.four-part.faults", "harmony.four-part.chord", "harmony.four-part.join",
      "harmony.melody.missing-chord", "harmony.melody.cadence", "harmony.melody.phrase",
      "harmony.compose.continuation", "harmony.compose.answer", "harmony.compose.modulation",
    ];
    expect([...placed].sort()).toEqual([...families].sort());
  });

  describe.each(WRITTEN_GRADES)("Grade %i", (grade) => {
    const plan = mock.BLUEPRINT[grade];
    const papers = SEEDS_HERE.map((seed) => mock.paper(content, grade, seed));
    const inSection = (p, id) => p.items.filter((i) => i.section === id);
    const isScores = (s) => !!s.scores;

    it("rebuilds the same paper from the same seed", () => {
      expect(sig(mock.paper(content, grade, 3))).toEqual(sig(papers[2]));
      expect(sig(papers[2])).not.toEqual(sig(papers[3]));
    });

    it("asks the exam's questions in order, for all of its marks", () => {
      papers.forEach((p) => {
        const order = plan.sections.map((s) => s.id);
        const at = p.items.map((i) => order.indexOf(i.section));
        expect(at).toEqual([...at].sort((a, b) => a - b));
        plan.sections.forEach((s) => expect(sum(inSection(p, s.id).map((i) => i.value)), s.id).toBeCloseTo(s.marks, 9));
        p.items.forEach((i) => expect(Number.isInteger(i.value), i.objectiveId).toBe(true));
        plan.sections.filter((s) => s.write).forEach((s) => {
          inSection(p, s.id).forEach((i) => expect(i).toMatchObject({ objectiveId: s.write, marks: i.value }));
        });
      });
    });

    it("prints small scores in one question and orchestral ones in the other, none twice", () => {
      papers.forEach((p) => {
        plan.sections.filter(isScores).forEach((s) => {
          const kinds = inSection(p, s.id).filter((i) => i.q.extract).map((i) => i.q.meta.kind);
          expect(kinds.length).toBe(2);
          kinds.forEach((kind) => expect(kind === "orchestra").toBe(s.scores === "full"));
        });
        const music = p.items.filter((i) => i.q.extract).map((i) => i.q.prompt);
        expect(new Set(music).size, `seed ${p.seed}`).toBe(music.length);
      });
    });

    it("asks one-mark questions of its own grade first, on every topic, and none twice", () => {
      papers.forEach((p) => {
        const gradeOf = new Map(WRITTEN_GRADES.filter((g) => g <= grade).flatMap((g) => gradeUnits(g).map((u) => [u.scheduledObjectiveId, g])));
        plan.sections.filter(isScores).forEach((s) => {
          const quick = inSection(p, s.id).filter((i) => !i.q.extract);
          const ids = quick.map((i) => i.objectiveId);
          ids.forEach((id) => expect(gradeOf.has(id)).toBe(true));
          Object.entries(mock.SCORE_TOPICS[s.scores]).filter(([, families]) => families.some((id) => gradeOf.has(id))).forEach(([topic, families]) => {
            const asked = families.filter((id) => ids.includes(id));
            expect(asked.length, `seed ${p.seed}: ${topic}`).toBeGreaterThan(0);
            const own = families.filter((id) => gradeOf.get(id) === grade);
            if (asked.some((id) => gradeOf.get(id) < grade)) own.forEach((id) => expect(asked, `seed ${p.seed}`).toContain(id));
          });
          const topics = quick.map((i) => mock.topicOf(i.objectiveId));
          topics.forEach((t) => expect(topics.filter((x) => x === t).length, `seed ${p.seed}: ${t}`).toBeLessThanOrEqual(mock.MOST_ALIKE));
        });
        const asked = p.items.filter((i) => !i.q.extract && !i.q.buildTask);
        const same = asked.map((i) => `${mock.topicOf(i.objectiveId)} ${i.q.answer}`);
        expect(new Set(same).size, `seed ${p.seed}`).toBe(same.length);
        const prompts = asked.map((i) => shown(i.q) + i.q.prompt);
        expect(new Set(prompts).size, `seed ${p.seed}`).toBe(prompts.length);
      });
    });

    it("gives every mark for a full set of right answers, and none for a blank paper, once stored", () => {
      papers.forEach((p) => {
        const rec = storage.normalizeMock(mock.record(p, allRight(p), { startedAt: 1, finishedAt: 2, limitMin: 180 }));
        expect(rec.items).toHaveLength(p.items.length);
        expect(mock.isBanded(rec)).toBe(true);
        expect(mock.tally(grade, rec.items)).toMatchObject({ earned: 100, marks: 100, band: "Distinction" });
        expect(mock.score(p, [])).toMatchObject({ earned: 0, marks: 100, band: "Below Pass" });
      });
    });
  });

  it("are not made without the scores", () => {
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    const missing = (questions) => Object.assign((r) => questions(r), {
      forObjective(id, r) {
        if (id.startsWith("analysis.score.")) throw new Error("no scores");
        return questions.forObjective(id, r);
      },
    });
    const without = { ...content, grades: content.grades.map((g) => ({ ...g, topics: g.topics.map((t) => (t.questions && t.questions.forObjective ? { ...t, questions: missing(t.questions) } : t)) })) };
    WRITTEN_GRADES.forEach((g) => expect(mock.paper(without, g, 1) === null, `Grade ${g}`).toBe(true));
    quiet.mockRestore();
  });
});

describe("mock marking and records", () => {
  const p = mock.paper(content, 2, 7);
  const extractAt = p.items.length - 1;
  const parts = p.items[extractAt].q.extract.parts.length;
  const responses = p.items.map((item, i) => {
    if (i === extractAt) return { earned: 2, picks: item.q.extract.parts.map(() => null) };
    return i % 2 ? { earned: 1, picks: [mock.answersOf(item.q)[0]] } : null;
  });

  it("takes one mark for a wrong quick answer, and a slip's share for one in a longer staff answer", () => {
    const lose = (find, credit) => {
      const k = p.items.findIndex(find);
      return mock.score(p, allRight(p).map((r, i) => (i === k ? mock.respondStaff(p.items[k], credit, null) : r))).earned;
    };
    expect(lose((i) => i.section === "terminology", 0)).toBe(74);
    expect(lose((i) => i.section === "rhythm" && i.marks === 1, 0)).toBe(74);
    expect(lose((i) => i.marks === 5 && i.q.buildTask, 6 / 7)).toBe(74);
    expect(lose((i) => i.marks === 5 && i.q.buildTask, 12 / 13), "full marks only for a right answer").toBe(74);
    expect(lose((i) => i.marks === 5 && i.q.buildTask, 0)).toBe(70);
  });

  it("costs six marks for six slips on the quickest questions, not a pass", () => {
    GRADES.filter((g) => g > 1).forEach((g) => {
      const paper = mock.paper(content, g, 3);
      const quick = new Set(paper.items.map((item, i) => (item.marks === 1 ? i : -1)).filter((i) => i >= 0).slice(0, 6));
      expect(mock.score(paper, allRight(paper).map((r, i) => (quick.has(i) ? null : r))).earned, `Grade ${g}`).toBe(69);
    });
  });

  it("asks for a whole scale to be written, where practice gives its letters", () => {
    [1, 2, 3].forEach((g) => {
      const { q } = mock.paper(content, g, 3).items.find((i) => i.objectiveId.startsWith("keys.scale.construct"));
      expect(text(q.prompt)).not.toContain("on their letters");
      expect(q.buildTask.unaided).toBeUndefined();
      expect(q.buildTask.label).toBe(q.a11yText);
      expect(staffCredit.parts(q.buildTask)).toBeGreaterThanOrEqual(6);
    });
  });

  it("scores each section by the worth of its right answers, out of 75", () => {
    const total = mock.score(p, responses);
    expect(total.sections.map((s) => s.section)).toEqual(mock.BLUEPRINT[2].sections.map((s) => s.id));
    total.sections.forEach((s) => {
      const idx = p.items.map((it, i) => i).filter((i) => p.items[i].section === s.section);
      const got = sum(idx.map((i) => (responses[i] ? p.items[i].value * responses[i].earned / p.items[i].marks : 0)));
      expect(s.earned).toBeCloseTo(got, 9);
    });
    expect(total.sections.find((s) => s.section === mock.EXTRACT).earned).toBeCloseTo(5 * 2 / parts, 9);
    expect(total.marks).toBe(75);
    expect(total.earned).toBe(Math.round(sum(total.sections.map((s) => s.earned))));
    expect(total.band).toBe(mock.bandOf(2, total.earned).name);
  });

  it("records each answer with its section and worth, enough to mark it again", () => {
    const rec = mock.record(p, responses, { startedAt: 1, finishedAt: 2, limitMin: 90, timedOut: true });
    expect(rec).toMatchObject({ seed: p.seed, grade: 2, limitMin: 90, timedOut: true, marks: 75, earned: mock.score(p, responses).earned });
    expect(rec.items[0].picks).toEqual([null]);
    expect(rec.items[1].picks).toEqual(rec.items[1].answers);
    expect(rec.items.map((it) => it.section)).toEqual(p.items.map((it) => it.section));
    expect(rec.items[extractAt].answers).toHaveLength(parts);
    expect(mock.tally(2, storage.normalizeMock(rec).items)).toEqual(mock.score(p, responses));
    expect(mock.isBanded(storage.normalizeMock(rec))).toBe(true);
    expect(mock.matches(mock.paper(content, 2, p.seed), rec)).toBe(true);
    const changed = Object.assign(JSON.parse(JSON.stringify(rec)), { questions: null });
    expect(mock.matches(mock.paper(content, 2, p.seed), changed)).toBe(true);
    changed.items[0].answers = ["something else"];
    expect(mock.matches(mock.paper(content, 2, p.seed), changed)).toBe(false);
  });

  it("loads a record marked one mark per question as unbanded", () => {
    const old = {
      seed: 5, grade: 2, startedAt: 1, finishedAt: 2, limitMin: 30, timedOut: false, earned: 9, marks: 17,
      items: [{ objectiveId: "keys.relative.g2", topicId: "g2-keys", marks: 1, earned: 1, picks: ["A minor"], answers: ["A minor"] }],
    };
    const rec = storage.normalize({ mocks: [old] }).mocks[0];
    expect(rec).toMatchObject({ earned: 9, marks: 17, limitMin: 30 });
    expect(rec.items[0]).toMatchObject({ section: "", value: 0, marks: 1, earned: 1 });
    expect(mock.isBanded(rec)).toBe(false);
  });

  it("are stored apart from practice: no SRS card, no answer count", () => {
    const store = state.create({ storage: fakeStore(), now: () => 5 });
    const rec = mock.record(p, responses, { startedAt: 1, finishedAt: 2, limitMin: 0 });
    store.recordMock(rec);
    expect(store.get().mocks).toHaveLength(1);
    expect(store.get().mocks[0]).toEqual(storage.normalizeMock(rec));
    expect(store.get().srs).toEqual({});
    expect(store.get().totalAnswered).toBe(0);
  });

  it("keeps the newest records, normalised", () => {
    const rec = mock.record(p, responses, { startedAt: 1, finishedAt: 2, limitMin: 0 });
    const many = Array.from({ length: storage.MOCK_LOG_MAX + 3 }, () => rec);
    const out = storage.normalize({ mocks: [{ grade: 2 }, { seed: 1, grade: 99, items: [] }, "x"].concat(many) }).mocks;
    expect(out).toHaveLength(storage.MOCK_LOG_MAX);
    const bad = storage.normalize({ mocks: [Object.assign({}, rec, {
      earned: -4, items: [{ picks: [3, null], answers: [null], value: 1e9, section: 4 }],
    })] }).mocks[0];
    expect(bad.earned).toBe(0);
    expect(bad.items[0]).toMatchObject({ picks: ["3", null], answers: [""], objectiveId: "", value: 75, section: "4" });
  });

  it("lays the paper out as a screen per question and per extract part", () => {
    const screens = mock.screens(p);
    expect(screens).toHaveLength(p.items.length - 1 + parts);
    expect(screens.slice(-parts).map((s) => [s.item, s.part, s.parts])).toEqual(Array.from({ length: parts }, (_, k) => [extractAt, k, parts]));
    expect(screens.filter((s) => mock.answered(s, responses)).map((s) => s.item)).toEqual(
      p.items.map((it, i) => i).filter((i) => i % 2 && i !== extractAt));
  });

  it("saves a sitting under its own resume key", () => {
    const store = fakeStore();
    const slot = quizResume.slot(quizResume.MOCK_KEY);
    slot.save({ savedAt: 10, at: 3 }, store);
    expect(quizResume.load(store, 10)).toBeNull();
    expect(slot.load(store, 10)).toEqual({ savedAt: 10, at: 3 });
    slot.clear(store);
    expect(slot.load(store, 10)).toBeNull();
  });
});
