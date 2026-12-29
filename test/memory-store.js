// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
// Stand-ins for localStorage. No DOM needed.
const { storage } = globalThis.MTT;

/** A store in memory, holding `entries` (text by key) to begin with. */
export function memoryStore(entries = {}) {
  const held = new Map(Object.entries(entries));
  return {
    getItem: (key) => (held.has(key) ? held.get(key) : null),
    setItem: (key, value) => held.set(key, String(value)),
    removeItem: (key) => held.delete(key),
    snapshot: () => Object.fromEntries(held),
  };
}

/** A store in memory holding saved progress `state`, or nothing without one. */
export const progressStore = (state) => memoryStore(state ? { [storage.KEY]: JSON.stringify(state) } : {});
