// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, it, expect } from "vitest";
import { answerable, families, ownForm } from "./question-families.js";
import givesAway from "../src/core/gives-away.js";
import termsData from "../src/content/data/terms.js";
import signsData from "../src/content/data/signs.js";
import directionsData from "../src/content/data/directions.js";
import { SAME_METRE, heads, signById, signsDrawn } from "./signs-drawn.js";
import terminology from "../src/content/generators/terminology.js";
import terminologyForms from "../src/content/generators/terminology-forms.js";

const { content, rng, music: M, notation, session } = globalThis.MTT;
const { TERMS, TERM_GRADES, UNLISTED } = termsData;
const { SIGNS, SIGN_GRADES } = signsData;
const { synonyms } = terminology;

const family = (grade, kind) => {
  const topic = content.grades.flatMap((g) => g.topics).find((t) => t.id === `g${grade}-terms`);
  const id = `terminology.${kind}.g${grade}`;
  return (r) => topic.questions.forObjective(id, r);
};

function sample(grade, kind, n = 400) {
  const r = rng.create(`terms-${kind}-${grade}`);
  const next = family(grade, kind);
  return Array.from({ length: n }, () => ownForm(() => next(r)));
}

const byTerm = new Map(TERMS.map((t) => [t.term, t]));
const byMeaning = (m) => TERMS.filter((t) => t.meaning === m);
const strip = (html) => html.replace(/<[^>]+>/g, "");
const forward = (q) => q.prompt.startsWith("What does") || q.prompt.startsWith("How should");
const termOf = (q) => (q.prompt.startsWith("What does")
  ? byTerm.get(strip(q.prompt).match(/^What does (.+) \(\w+\.\) mean\?$/)[1])
  : byMeaning(q.answer)[0]);
const ranking = (q) => /Which of these is/.test(q.prompt);
// The term a question asks about, whichever way round it asks.
const askedTerm = (q) => (forward(q) ? termOf(q) : byTerm.get(q.answer));

describe("terms - vocabulary", () => {
  it("gives every term its own note about the word itself", () => {
    const notes = TERMS.map((t) => t.note);
    notes.forEach((n, i) => expect(n.length, TERMS[i].term).toBeGreaterThan(20));
    expect(new Set(notes).size).toBe(notes.length);
  });

});

// Each grade's Terms list as the specification prints it (Grades 1-5 p. 18,
// Grades 6-8 p. 21): one entry per bullet, every written form it gives.
// "affretare" and "sost" are printed without the second t and the full stop.
const SPEC_TERMS = {
  1: [["a tempo"], ["accelerando", "accel."], ["adagio"], ["allegretto"], ["allegro"], ["andante"], ["cantabile"],
    ["crescendo", "cresc."], ["da capo", "d.c."], ["decrescendo", "decresc."], ["diminuendo", "dim."], ["dolce"],
    ["f", "forte"], ["ff", "fortissimo"], ["fine", "al fine"], ["legato"], ["mf", "mezzo forte"], ["moderato"],
    ["mp", "mezzo piano"], ["p", "piano"], ["pp", "pianissimo"], ["rallentando", "rall."],
    ["ritardando", "ritard.", "rit."], ["staccato", "stacc."]],
  2: [["alla marcia"], ["allargando"], ["con moto"], ["con", "col"], ["dal segno", "d.s."], ["e", "ed"],
    ["espressivo", "espress."], ["fp", "fortepiano"], ["grave"], ["grazioso"], ["largo"], ["lento"], ["ma"],
    ["meno"], ["meno mosso"], ["molto"], ["non troppo"], ["più"], ["più mosso"], ["poco", "poco a poco"],
    ["presto"], ["ritenuto", "riten.", "rit."], ["senza"], ["vivace", "vivo"]],
  3: [["agitato"], ["andantino"], ["animato"], ["ben"], ["con forza"], ["energico"], ["giocoso"], ["leggiero"],
    ["maestoso"], ["marcato", "marc."], ["pesante"], ["prestissimo"], ["prima", "primo"], ["risoluto"],
    ["scherzando"], ["semplice"], ["sempre"], ["sforzando", "sforzato", "sfz", "sf"], ["simile", "sim."],
    ["sostenuto", "sost."], ["subito", "sub."], ["tranquillo"], ["triste", "tristamente"]],
  4: [["affettuoso"], ["alla breve"], ["amabile"], ["appassionato"], ["assai"], ["come prima"],
    ["comodo", "tempo comodo"], ["con brio"], ["deciso"], ["larghetto"], ["mesto"], ["misterioso"], ["ritmico"],
    ["rubato", "tempo rubato"], ["stringendo"],
    ["animé"], ["douce"], ["lent"], ["modéré"], ["retenu"], ["vite"]],
  5: [["a niente"], ["ad libitum", "ad lib."], ["attacca"], ["cantando"], ["con dolore"], ["con spirito"],
    ["doloroso"], ["largamente"], ["morendo"], ["perdendosi"], ["quasi"], ["rinforzando", "rf", "rfz", "rinf."],
    ["smorzando", "smorz."], ["sonoro"], ["sotto voce"],
    ["langsam"], ["lebhaft"], ["mässig"], ["ruhig"], ["schnell"], ["traurig"]],
  6: [["adagietto"], ["affrettando"], ["amore"], ["a piacere"], ["calando"], ["delicato"], ["dolciss.", "dolcissimo"],
    ["dolente"], ["giusto"], ["marziale"], ["mezza voce"], ["possibile"], ["prestissimo"], ["seconda", "secondo"],
    ["soave"], ["spiritoso"], ["strepitoso"], ["tanto"], ["teneramente"], ["tenerezza"], ["tenuto"], ["volta"],
    ["à"], ["avec"], ["doux"], ["encore"], ["et"], ["non"], ["peu"], ["plus"], ["sans"], ["très"], ["un", "une"],
    ["ausdruck", "ausdrucksvoll"], ["ein"], ["etwas"], ["geschwind"], ["langsamer"], ["mit"], ["nicht"], ["ohne"],
    ["rasch"], ["sehr"], ["und"], ["ziemlich"], ["zu"]],
  7: [["brillante"], ["colla parte"], ["facile"], ["fuoco"], ["legg.", "leggiero"], ["l'istesso"],
    ["lunga", "lunga pausa"], ["marc.", "marcato"], ["ossia"], ["piacevole"], ["pochettino", "poch."], ["pochiss."],
    ["segue"], ["sopra"], ["veloce"],
    ["1er mouvt.", "1er mouvement"], ["assez"], ["au mouvt.", "au mouvement"], ["cédez"], ["en animant"],
    ["en serrant"], ["mais"], ["moins"], ["ralentir"], ["sonore"], ["vif"],
    ["aber"], ["doch"], ["empfindung"], ["fröhlich"], ["gesangvoll"], ["langsamer als"], ["süss"], ["voll"],
    ["zart"]],
  8: [["affrettare", "affrettando"], ["ancora"], ["brioso"], ["calma"], ["calmato"], ["doppio movimento"],
    ["estinto"], ["incalzando"], ["lacrimoso"], ["legatissimo"], ["loco"], ["lusingando"], ["mancando"], ["misura"],
    ["nobilmente"], ["parlando"], ["piangevole"], ["precipitando"], ["scherzo", "scherzoso"], ["stretto"], ["tosto"],
    ["volante"],
    ["en dehors"], ["légèrement"], ["modérément"], ["peu à peu"], ["presser", "pressez"],
    ["bewegt"], ["breit"], ["einfach"], ["gesprochen"], ["immer"], ["lebhafter"], ["leicht"], ["leise"],
    ["ruhiger"], ["schleppend"], ["schneller"], ["wenig"], ["wieder"]],
};
// Terms drilled from outside the Terms lists: the words that name the pause,
// tenuto and staccatissimo signs, and the instrumental directions.
const OTHER_TERMS = {
  1: ["Fermata (pause)"],
  2: ["Staccatissimo", "Tenuto (ten.)"],
  4: ["Pizzicato (pizz.)", "Arco", "Con sordino (con sord.)", "Senza sordino (senza sord.)", "Avec sourdines",
    "Sans sourdines", "Sul G"],
  5: ["Una corda", "Tre corde", "Con pedale", "Senza pedale", "Mano sinistra (m.s.)", "Mano destra (m.d.)"],
};
// Each written form a term's name gives: "Ritardando (ritard., rit.)" is
// ritardando, ritard. and rit.
const formsOf = (t) => t.term.toLowerCase().replace(/-/g, " ").split(/\s*[(),]\s*/).filter(Boolean);
const SPEC_GRADES = Object.keys(SPEC_TERMS).map(Number);
// The grade that first names a term, in a Terms list or otherwise.
function firstNamed(t) {
  const forms = formsOf(t);
  const named = SPEC_GRADES.filter((g) => SPEC_TERMS[g].some((bullet) => bullet.some((f) => forms.includes(f))));
  const other = Object.keys(OTHER_TERMS).map(Number).filter((g) => OTHER_TERMS[g].includes(t.term));
  return Math.min(...named, ...other);
}
// The Signs lists, and the signs among the instrumental directions: the bow
// marks at Grade 4, the pedal marking and arpeggiation at Grade 5.
const SPEC_SIGNS = {
  1: ["accent", "common", "cresc", "dim", "fermata", "metronome", "repeat", "slur", "staccato", "tie"],
  2: ["allabreve", "marcato", "multirest", "ottava", "semistaccato", "staccatissimo", "tenuto", "voltas"],
  3: [],
  4: ["downBow", "upBow"],
  5: ["arpeggio", "pedal"],
};
const GRADES = [1, 2, 3, 4, 5];
const sorted = (list) => [...list].sort((a, b) => a.localeCompare(b));

describe("grade lists follow the specification", () => {
  it.each(SPEC_GRADES)("drills every form in the Grade %i Terms list by that grade", (grade) => {
    const known = new Set(TERMS.filter((t) => t.lvl <= grade).flatMap(formsOf));
    SPEC_TERMS[grade].flat().forEach((form) => expect(known.has(form), form).toBe(true));
  });

  it("places each term at the first grade that names it, and no term that none names", () => {
    TERMS.forEach((t) => expect(t.lvl, t.term).toBe(firstNamed(t)));
    expect(sorted(TERMS.filter((t) => t.lvl === Infinity).map((t) => t.term))).toEqual(sorted(UNLISTED));
  });

  it.each(GRADES)("Grade %i signs are exactly the specification's", (grade) => {
    expect(sorted(SIGNS.filter((s) => s.lvl === grade).map((s) => s.id))).toEqual(sorted(SPEC_SIGNS[grade]));
  });

  it("places every term in one specification grade or marks it unlisted", () => {
    const placed = Object.values(TERM_GRADES).flat().concat(UNLISTED);
    expect(sorted(placed)).toEqual(sorted(TERMS.map((t) => t.term)));
    expect(new Set(placed).size).toBe(placed.length);
  });

  it("places every sign in one specification grade", () => {
    const placed = Object.values(SIGN_GRADES).flat();
    expect(sorted(placed)).toEqual(sorted(SIGNS.map((s) => s.id)));
  });
});

// What a learner reads or picks from, mapped back to the terms and signs it
// could stand for: a choice may name one or give its meaning, and a staff may
// carry a written term or draw a sign.
const termsBy = new Map();
const signsBy = new Map();
const index = (map, key, entry) => map.set(key, (map.get(key) || []).concat(entry));
TERMS.forEach((t) => { [t.term, t.meaning, terminology.writtenForm(t)].forEach((k) => index(termsBy, k, t)); });
SIGNS.forEach((s) => { [s.name, s.meaning].forEach((k) => index(signsBy, k, s)); });
const TERMINOLOGY_FAMILY = /^(terminology\.(terms|signs)|analysis\.extract)\.g\d$/;

describe("nothing a question asks comes from a later grade", () => {
  it.each(SPEC_GRADES)("Grade %i terms, signs and extract questions", (grade) => {
    const grades = content.grades.filter((g) => g.grade === grade);
    const fams = families(grades).filter((f) => TERMINOLOGY_FAMILY.test(f.id));
    expect(fams.length).toBeGreaterThan(0);
    const r = rng.create(`grade-scope-${grade}`);
    const fits = (entries, what) => {
      if (entries) expect(entries.some((e) => e.lvl <= grade), `Grade ${grade}: ${what}`).toBe(true);
    };
    for (const f of fams) {
      for (let i = 0; i < 300; i++) {
        const q = f.topic.questions.forObjective(f.id, r);
        for (const spec of [q.prompt, ...(q.choices || [])].flatMap(notation.staffSpecs).flatMap((sp) => sp.staves || [sp])) {
          heads(spec).forEach((n) => [n.text, n.dynamic].filter(Boolean).forEach((mark) => fits(termsBy.get(mark), mark)));
          signsDrawn(spec).forEach((s) => expect(s.lvl, `Grade ${grade}: ${s.id}`).toBeLessThanOrEqual(grade));
        }
        for (const part of answerable(q)) {
          const asked = /<b>(.+?)<\/b>/.exec(part.prompt);
          if (asked) fits(termsBy.get(strip(asked[1])), strip(asked[1]));
          part.choices.forEach((c) => { fits(termsBy.get(c), c); fits(signsBy.get(c), c); });
        }
      }
    }
  });
});

describe("terms - questions", () => {
  it.each(SPEC_GRADES)("Grade %i asks all four ways round", (grade) => {
    const qs = sample(grade, "terms");
    expect(qs.some((q) => q.prompt.startsWith("What does"))).toBe(true);
    expect(qs.some((q) => q.prompt.startsWith("Which term means"))).toBe(true);
    expect(qs.some((q) => q.prompt.startsWith("How should") && notation.staffSpecs(q.prompt).length === 1)).toBe(true);
    expect(qs.some((q) => /Which of these is the <b>(slowest|fastest|quietest|loudest)/.test(q.prompt))).toBe(true);
  });

  it.each(SPEC_GRADES)("Grade %i never offers a synonym of the answer as a wrong choice", (grade) => {
    for (const q of sample(grade, "terms").filter((x) => !ranking(x))) {
      const t = askedTerm(q);
      for (const c of q.choices.filter((x) => x !== q.answer)) {
        const others = forward(q) ? byMeaning(c) : [byTerm.get(c)];
        expect(others.length, c).toBeGreaterThan(0);
        others.forEach((o) => expect(synonyms(o, t), `${t.term} vs ${o.term}`).toBe(false));
      }
    }
  });

  it.each(SPEC_GRADES.slice(1))("Grade %i asks mostly the terms it adds", (grade) => {
    const asked = sample(grade, "terms").filter((q) => !ranking(q)).map(askedTerm);
    expect(asked.filter((t) => t.lvl === grade).length / asked.length).toBeGreaterThan(0.4);
  });

  it("draws distractors from the answer's own category while it has enough", () => {
    for (const q of sample(5, "terms").filter((x) => x.prompt.startsWith("What does"))) {
      const t = termOf(q);
      const peers = TERMS.filter((x) => x.cat === t.cat && !synonyms(x, t));
      if (new Set(peers.map((x) => x.meaning)).size < 3) continue;
      for (const c of q.choices) expect(byMeaning(c).some((x) => x.cat === t.cat), `${t.term}: ${c}`).toBe(true);
    }
  });

  it("orders slowest, fastest, quietest and loudest correctly", () => {
    const qs = [1, 3, 5].flatMap((g) => sample(g, "terms")).filter((q) => /Which of these is/.test(q.prompt));
    for (const q of qs) {
      const word = q.prompt.match(/<b>(\w+)<\/b>/)[1];
      const key = /slow|fast/.test(word) ? "pace" : "loud";
      const ranks = q.choices.map((c) => byTerm.get(c)[key]);
      expect(new Set(ranks).size).toBe(4);
      const want = /slowest|quietest/.test(word) ? Math.min(...ranks) : Math.max(...ranks);
      expect(byTerm.get(q.answer)[key]).toBe(want);
    }
  });

  it("writes a term in context as a player would see it", () => {
    for (const q of sample(2, "terms").filter((x) => x.prompt.startsWith("How should"))) {
      const first = notation.staffSpecs(q.prompt)[0].notes[0];
      const mark = first.dynamic || first.text;
      expect(mark).toBeTruthy();
      expect(q.a11yText).toContain(mark);
    }
  });
});

// What a meaning says first, before any comparison: "fairly quick" for
// "fairly quick, slower than allegro".
const quality = (t) => t.meaning.toLowerCase().split(/[,:]| than /)[0];
// Words that opposites and unrelated meanings share.
const COMMON_WORDS = new Set(["a", "an", "and", "as", "at", "by", "in", "of", "on", "or", "the", "to", "with", "without",
  "very", "fairly", "gradually", "getting", "movement", "style", "back", "not", "section", "little", "mute", "mutes"]);

describe("two answers that are both right", () => {
  it("accepts very fast for Prestissimo, and never sets it against Presto", () => {
    const [presto, prestissimo] = ["Presto", "Prestissimo"].map((name) => byTerm.get(name));
    expect(prestissimo.meaning).toMatch(/^very fast/);
    expect(terminology.synonyms(presto, prestissimo)).toBe(true);
    const r = rng.create("presto");
    for (let i = 0; i < 300; i++) {
      [presto, prestissimo].forEach((t) => {
        const other = t === presto ? prestissimo : presto;
        const q = terminology.aboutTerm(r, t, terminology.termsUpTo(8), 0.35 + 0.65 * r.next());
        [other.term, other.meaning, "fast", "very fast"].forEach((wrong) => expect(q.choices, q.prompt).not.toContain(wrong));
      });
    }
  });

  it("offers no other sign that the music also shows", () => {
    const r = rng.create("signs-shown");
    SIGNS.forEach((s) => {
      for (let i = 0; i < 60; i++) {
        const q = terminology.aboutSign(r, s, terminology.signsUpTo(5), 0.45 + 0.55 * r.next());
        const [spec] = notation.staffSpecs(q.prompt);
        const metre = SAME_METRE[spec.timeSignature];
        [...signsDrawn(spec), ...(metre ? [signById(metre)] : [])].filter((x) => x !== s).forEach((x) => {
          expect(q.choices, s.id).not.toContain(x.name);
          expect(q.choices, s.id).not.toContain(x.meaning);
        });
      }
    });
  });

  it("draws no other sign that says what the question asks for", () => {
    const r = rng.create("signs-offered");
    SIGNS.forEach((s) => {
      for (let i = 0; i < 40; i++) {
        const q = terminology.aboutSign(r, s, terminology.signsUpTo(5), 0.44);
        expect(q.choices, s.id).toHaveLength(4);
        const right = q.choices.filter((c) => {
          const [spec] = notation.staffSpecs(c);
          return [...signsDrawn(spec), signById(SAME_METRE[spec.timeSignature])].includes(s);
        });
        expect(right, s.id).toEqual([q.answer]);
      }
    });
  });

  it("does not show which drawn sign is right by the notes it is on", () => {
    const r = rng.create("signs-notes");
    const shape = (c) => {
      const notes = notation.staffSpecs(c)[0].notes || [];
      return `${notes.some(Array.isArray)} ${notes.length > 0 && notes.flat().every((n) => n.duration === "h")}`;
    };
    SIGNS.filter((s) => s.id !== "multirest").forEach((s) => {
      for (let i = 0; i < 40; i++) {
        const q = terminology.aboutSign(r, s, terminology.signsUpTo(5), 0.44);
        expect(q.choices.filter((c) => shape(c) === shape(q.answer)).length, s.id).toBeGreaterThan(1);
      }
    });
  });

  it("offers no stronger form of the sign asked for", () => {
    const r = rng.create("signs-stronger");
    SIGNS.filter((s) => s.intensifies).forEach((stronger) => {
      for (let i = 0; i < 60; i++) {
        const q = terminology.aboutSign(r, signById(stronger.intensifies), terminology.signsUpTo(5), 0.44);
        expect(q.choices.flatMap((c) => signsDrawn(notation.staffSpecs(c)[0]))).not.toContain(stronger);
      }
    });
  });

  it("counts a sign asked for again as the same question, and names it once answered", () => {
    const r = rng.create("signs-again");
    SIGNS.forEach((s) => {
      const [a, b] = [1, 2].map(() => terminology.aboutSign(r, s, terminology.signsUpTo(5), 0.44));
      expect(session.wording(a)).toBe(session.wording(b));
      expect(givesAway.namesAnswer(a.explanation, a), s.id).toBe(true);
    });
  });

  it("never sets Presto against another word for quick", () => {
    const quick = ["Presto", "Schnell", "Vite", "Veloce", "Tosto", "Rasch", "Geschwind"].map((name) => byTerm.get(name));
    quick.forEach((t) => expect(terminology.synonyms(quick[0], t), t.term).toBe(true));
  });

  it("draws harmonics only on notes a violin has as natural harmonics", () => {
    const { DIRECTIONS } = directionsData;
    const natural = new Set(["G3", "D4", "A4", "E5"].flatMap((s) => [12, 19, 24, 28].map((up) => M.spelledToMidi(M.parseSpelled(s[0], Number(s[1]))) + up)));
    const r = rng.create("harmonics");
    for (let i = 0; i < 40; i++) {
      const { notes } = DIRECTIONS.find((d) => d.term === "harmonic").spec(r);
      expect(notes).toHaveLength(4);
      notes.forEach((n) => expect(natural.has(M.spelledToMidi(n)), M.spelledNoteName(n)).toBe(true));
    }
  });
});

describe("terms - closest in meaning", () => {
  it("relates every term to those of its kind that name the same quality", () => {
    const loose = [];
    for (const t of TERMS.filter((x) => x.same)) {
      for (const o of TERMS.filter((x) => x.cat === t.cat && !terminology.overlaps(x, t))) {
        const shared = givesAway.sharedWords(quality(t), quality(o)).filter((w) => !COMMON_WORDS.has(w));
        if (shared.length) loose.push(`${t.term} (${t.meaning}) / ${o.term} (${o.meaning})`);
      }
    }
    expect(loose).toEqual([]);
  });

  it.each(SPEC_GRADES.slice(1))("Grade %i never marks wrong a term that is close to the one asked about", (grade) => {
    const r = rng.create(`closest-${grade}`);
    for (let i = 0; i < 1500; i++) {
      const q = terminologyForms.similarTermQuestion(r, grade);
      const t = byTerm.get(strip(q.prompt).match(/closest in meaning to (.+)\?$/)[1]);
      expect(synonyms(byTerm.get(q.answer), t), `${t.term}: ${q.answer}`).toBe(true);
      const close = q.choices.filter((c) => c !== q.answer && terminology.overlaps(byTerm.get(c), t));
      expect(close, `${t.term}: ${q.answer}`).toEqual([]);
      const rivals = q.choices.filter((c) => c !== q.answer && byTerm.get(c).cat === t.cat);
      expect(rivals.length, `${t.term}: ${q.choices}`).toBeGreaterThan(0);
    }
  });

  it.each(SPEC_GRADES)("Grade %i never calls a meaning false that overlaps the term's own", (grade) => {
    const r = rng.create(`statement-${grade}`);
    for (let i = 0; i < 1500; i++) {
      const q = terminologyForms.termStatementQuestion(r, grade);
      const [, term, meaning] = /<b>(.+?)<\/b> means <b>(.+?)<\/b>/.exec(q.prompt).map(strip);
      if (byTerm.get(term).meaning === meaning) continue;
      byMeaning(meaning).forEach((o) => expect(terminology.overlaps(o, byTerm.get(term)), `${term}: ${meaning}`).toBe(false));
    }
  });
});

describe("signs - questions", () => {
  it("Grade 1 draws only Grade 1 signs; Grade 5 reaches all of them", () => {
    const names = (qs) => new Set(qs.map((q) => q.answer));
    const isDrawn = (c) => notation.staffSpecs(c).flatMap(signsDrawn).some((s) => s.lvl === 1);
    const g1 = SIGNS.filter((s) => s.lvl === 1);
    for (const q of sample(1, "signs")) {
      expect(q.choices.every((c) => /^a (tie|slur)$/.test(c) || g1.some((s) => s.name === c || s.meaning === c) || isDrawn(c)), q.prompt).toBe(true);
    }
    const reached = names(sample(5, "signs", 800));
    SIGNS.forEach((s) => expect(reached.has(s.name) || reached.has(s.meaning), s.id).toBe(true));
  });

  it("tells a tie from a slur by the pitches it joins", () => {
    const qs = sample(1, "signs").filter((q) => q.answer === "a tie" || q.answer === "a slur");
    expect(new Set(qs.map((q) => q.answer)).size).toBe(2);
    for (const q of qs) {
      const [, held, next] = notation.staffSpecs(q.prompt)[0].notes;
      const same = held.letter === next.letter && held.octave === next.octave;
      expect(q.answer).toBe(same ? "a tie" : "a slur");
      expect(notation.staffSpecs(q.prompt)[0].label).not.toMatch(/\btie|slur/);
    }
  });

  it("never names the sign in the text alternative of a drawn sign", () => {
    for (const q of sample(5, "signs").filter((x) => x.a11yText)) {
      const s = SIGNS.find((x) => x.name === q.answer || x.meaning === q.answer);
      if (!s) continue;
      expect(q.a11yText.toLowerCase(), s.id).not.toContain(s.name.toLowerCase());
    }
  });
});
