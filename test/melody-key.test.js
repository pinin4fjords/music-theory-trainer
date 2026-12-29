// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import keysForms from "../src/content/generators/keys-forms.js";

const { rng, music: M, notation: N } = globalThis.MTT;

const FORMS = [
  { name: "melody without a key signature", ask: keysForms.melodyKeyQuestion, grades: [1, 2, 3, 4, 5] },
  { name: "melody under a key signature", ask: keysForms.relativeKeyMelodyQuestion, grades: [2, 3, 4, 5] },
];
const cases = FORMS.flatMap(({ name, ask, grades }) => grades.map((grade) => ({ name, ask, grade })));

describe("the marked melody in an answer on its key", () => {
  it.each(cases)("shows what the explanation names, for a $name at Grade $grade", ({ ask, grade }) => {
    for (let i = 0; i < 40; i++) {
      const q = ask(rng.create(`marked-${i}`), grade);
      const [asked] = N.staffSpecs(q.prompt);
      const [{ brackets, ...marked }] = N.staffSpecs(q.explanation);
      expect(marked).toEqual(asked);
      expect(asked.brackets).toBeUndefined();

      const last = asked.notes.length - 1;
      const at = brackets.map(([from, to]) => { expect(from).toBe(to); return from; });
      expect(at.at(-1)).toBe(last);
      if (q.meta.mode === "minor") {
        const seventh = M.keyScale(q.meta.key, "minor")[6];
        const raised = asked.notes.flatMap((n, k) => (M.sameName(n, seventh) ? [k] : []));
        expect(raised.length).toBeGreaterThan(0);
        expect(at).toEqual([...raised, last]);
      }
      const words = N.plainText(q.explanation, true);
      brackets.forEach(([, , label]) => expect(words).toContain(label));
      expect(q.explanation).toContain(`over note ${last + 1}.`);
    }
  });
});
