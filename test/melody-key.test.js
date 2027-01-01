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

describe("the rings in an answer on a melody's key", () => {
  it.each(cases)("show the notes that settle it, for a $name at Grade $grade", ({ ask, grade }) => {
    for (let i = 0; i < 40; i++) {
      const q = ask(rng.create(`marked-${i}`), grade);
      const [{ notes }] = N.staffSpecs(q.prompt);
      const columnsOf = (ring) => ring.at.map(([[, , , column]]) => column);
      const keyNote = q.rings.at(-1);
      expect(columnsOf(keyNote)).toEqual([notes.length - 1]);
      expect(keyNote.says).toContain(M.spelledName(notes.at(-1)));
      if (q.meta.mode === "minor") {
        const seventh = M.keyScale(q.meta.key, "minor")[6];
        const raised = notes.flatMap((n, k) => (M.sameName(n, seventh) ? [k] : []));
        expect(raised.length).toBeGreaterThan(0);
        expect(columnsOf(q.rings[0])).toEqual(raised);
      }
    }
  });
});
