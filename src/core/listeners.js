// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* core/listeners.js - sets of subscribers.
 *
 * Default export: the module's API object.
 *   listenerList() -> { add, emit }: add(fn) subscribes fn and returns an
 *        unsubscribe. emit(arg) calls each; one that throws does not stop the
 *        others.
 */
function listenerList() {
  const fns = [];
  return {
    add(fn) {
      fns.push(fn);
      return () => {
        const i = fns.indexOf(fn);
        if (i >= 0) fns.splice(i, 1);
      };
    },
    // Iterates a copy because a listener may unsubscribe while being notified.
    emit(arg) { fns.slice().forEach((fn) => { try { fn(arg); } catch { /* ok */ } }); },
  };
}

const api = { listenerList };

export default api;
