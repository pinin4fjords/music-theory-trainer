// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/app.js - the application orchestrator.
 *
 * Creates the state store and a session RNG, builds the shared `ctx` the views
 * receive, registers views with the router, and hands the DOM-facing concerns
 * to the controllers in ui/app/ (header, section tabs, MIDI row, piano, theme, Gist sync, save
 * warning, audio gestures and reduced motion). Each controller takes the
 * collaborators it needs explicitly.
 *
 * `boot(opts)` returns the live app object, so DOM tests can drive it with an
 * injected document, storage and seed.
 *
 * Default export: the module's API object.
 */
import rng from "../core/rng.js";
import music from "../music.js";
import topics from "../core/topics.js";
import trends from "../core/trends.js";
import diagnose from "../core/diagnose.js";
import notation from "../notation.js";
import audio from "../audio.js";
import midiInput from "../midi-input.js";
import analytics from "../core/analytics.js";
import storage from "../core/storage.js";
import quizResume from "../core/quiz-resume.js";
import persistApi from "../core/persist.js";
import gistApi from "../core/gist.js";
import content from "../content/index.js";
import excerpts from "../content/aural/excerpts.js";
import afterExcerpts from "./after-excerpts.js";
import session from "../core/session.js";
import state from "../core/state.js";
import components from "./components.js";
import routerApi from "./router.js";
import dataView from "./views/data.js";
import homeView from "./views/home.js";
import learnView from "./views/learn.js";
import quizView from "./views/quiz.js";
import teachView from "./views/teach.js";
import placementView from "./views/placement.js";
import mockView from "./views/mock.js";
import auralTestView from "./views/aural-test.js";
import explainerView from "./views/explainer.js";
import playgroundView from "./views/playground.js";
import progressView from "./views/progress.js";
import referenceView from "./views/reference.js";
import auralView from "./views/aural.js";
import examsView from "./views/exams.js";
import aboutView from "./views/about.js";
import creditsView from "./views/credits.js";
import headerController from "./app/header.js";
import sectionsController from "./app/sections.js";
import midiController from "./app/midi.js";
import pianoController from "./app/piano.js";
import printedScore from "./printed-score.js";
import themeController from "./app/theme.js";
import syncController from "./app/sync.js";
import updateController from "./app/update.js";
import saveWarningController from "./app/save-warning.js";
import environmentController from "./app/environment.js";

function boot(opts) {
  opts = opts || {};
  const doc = opts.document || globalThis.document;

  // Durable persistence: mirrors every save to IndexedDB + an optional linked file, and
  // takes in what those copies hold that this one lacks. Injectable for tests.
  const persist = opts.persist || persistApi.create({
    serialize: (s) => storage.exportJSON(s),
    onFound: (copy) => adopt(copy),
  });
  const win = opts.window || globalThis;
  const FILE_WRITE = persistApi.FILE_WRITE;

  const store = state.create({
    storage: opts.storage || null,
    now: opts.now,
    gradeOf: trends.gradeFinder(content),
    onPersist: (s) => {
      Promise.resolve(persist.mirror(s)).then(noteFileResult, () => {});
    },
  });
  audio.setEnabled(store.settings().sound);

  // Create the ARIA-live announcement region up front so it is always present.
  components.ensureLiveRegion();

  const main = doc.getElementById("main");
  notation.autoHydrate(main);
  const navButtons = [...doc.querySelectorAll("header.appbar [data-tab], nav.subtabs [data-tab]")];

  const router = routerApi.create({
    mainEl: main,
    navButtons: [...navButtons, ...doc.querySelectorAll("header.appbar [data-section]")],
    window: win,
    onNavigate: (name) => {
      components.closeModals();
      sections.show(name);
      piano.showRoute(name);
    },
  });

  const gist = opts.gist !== undefined ? opts.gist : gistApi;
  const midi = opts.midi || midiInput;

  const header = headerController.create({
    doc, store, router, navButtons, getResumeStore: () => ctx.resumeStore,
  });
  const sections = sectionsController.create({ doc, router, storage: opts.resumeStorage || null });
  midiController.create({ doc, store, midi });
  const piano = pianoController.create({ doc });
  printedScore.install(doc);
  const theme = themeController.create({ doc, store });

  // Keep the header's grade and streak current whenever state changes.
  store.subscribe(header.syncHeader);
  audio.onEnabledChange(() => {
    if (store.settings().sound !== audio.isEnabled()) store.setSetting("sound", audio.isEnabled());
  });
  store.subscribe(() => {
    audio.setEnabled(store.settings().sound);
    theme.applyTheme();
  });

  const sync = syncController.create({ doc, win, store, gist, router });
  const saveWarning = saveWarningController.create({
    doc, store, gist, router, subscribeSync: sync.subscribeSync, notifySync: sync.notifySync,
  });
  environmentController.create({ doc });

  const ctx = {
    store,
    content: content,
    music: music,
    notation: notation,
    audio: audio,
    session: session,
    topics: topics,
    diagnose: diagnose,
    analytics: analytics,
    storage: storage,
    persist,
    gist,
    midi,
    piano,
    rng: rng,
    router,
    C: components,
    now: opts.now || (() => Date.now()),
    seed: opts.seed, // fixed seed in tests; undefined => time-seeded in production
    quizResume: quizResume,
    excerpts,
    mockResume: quizResume.slot(quizResume.MOCK_KEY),
    auralTestResume: quizResume.slot(quizResume.AURAL_TEST_KEY),
    resumeStore: opts.resumeStorage || null, // injectable for tests; null => quizResume uses the global localStorage
    persistStatus: { supported: false, fileSupported: false, fileLinked: false },
    refreshPersistStatus,
    noteFileResult,
    syncGist: sync.syncGist,
    subscribeSync: sync.subscribeSync,
    copyToChoose: sync.copyToChoose,
    chooseCopy: sync.chooseCopy,
    update: opts.update || updateController.create({ win }),
  };
  router.setContext(ctx);
  const paintHomeStatus = () => { if (router.getCurrent() === "home") homeView.paintSaveStatus(main, ctx); };
  sync.subscribeSync(paintHomeStatus);

  router.register("data", dataView.render);
  router.register("home", homeView.render);
  router.register("learn", learnView.render);
  router.register("teach", afterExcerpts(teachView.render));
  router.register("aural", auralView.render);
  router.register("explore", explainerView.render);
  router.register("play", playgroundView.render);
  router.register("quiz", afterExcerpts(quizView.render));
  router.register("progress", progressView.render);
  router.register("placement", afterExcerpts(placementView.render));
  router.register("mock", afterExcerpts(mockView.render));
  router.register("aural-test", afterExcerpts(auralTestView.render));
  router.register("exams", afterExcerpts(examsView.render));
  router.register("reference", referenceView.render);
  router.register("about", aboutView.render);
  router.register("credits", creditsView.render);
  // Show or clear the warning about the linked file, given what mirror() resolved to.
  // Returns whether progress was saved to it.
  function noteFileResult(result) {
    const kind = result && result.file;
    const failed = ![FILE_WRITE.OK, FILE_WRITE.UNLINKED].includes(kind);
    if (failed && saveWarning.getFileWarning() !== kind) refreshPersistStatus();
    saveWarning.setFileWarning(failed ? kind : null);
    return kind === FILE_WRITE.OK;
  }

  function refreshPersistStatus() {
    return persist.init().then((status) => {
      ctx.persistStatus = Object.assign({}, status);
      return ctx.persistStatus;
    }).catch(() => ctx.persistStatus);
  }

  // Take in progress found in another copy, and show it.
  function adopt(copy) {
    if (store.hydrate(copy)) sync.afterAdopt();
  }

  theme.applyTheme();
  header.syncHeader();
  router.fromHash(); // open the page named in the URL hash (or home)

  saveWarning.renderSaveWarning();
  excerpts.load();

  // After first paint: request durable storage, reconcile local copies, then
  // sync with the GitHub Gist if the user is connected.
  Promise.resolve().then(async () => {
    try {
      // Before init, which can wait on a browser prompt while the learner practises.
      (await persist.readCopies()).forEach(adopt);
      ctx.persistStatus = await persist.init();
      paintHomeStatus();
    } catch { /* persistence is best-effort */ }
    sync.markReconciled();
    sync.syncQuietly();
  });

  return { router, store, ctx };
}

const api = { boot };

export default api;
