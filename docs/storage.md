# Progress storage and migration

[Developer docs](README.md)

Progress, settings and optional per-lab notes are stored locally,
**per-browser and per-device**. There is no server, by design - so every visitor gets their
own private progress.

Durability without a backend (`src/core/persist.js`):

- **`navigator.storage.persist()`** is requested on load, asking the browser not to evict
  the data under storage pressure.
- An **IndexedDB mirror** (sturdier and larger than `localStorage`) is written on every
  change, so a cleared `localStorage` can recover.
- An optional **linked save-file** (File System Access API): pick a file once and every
  change auto-saves to it. Point it at a Drive/Dropbox folder and progress follows you
  across devices - no accounts, no server. Chromium-only; other browsers fall back to the
  manual **Back up / Restore** file (still available everywhere).
- Optional **GitHub Gist sync**: connect once with a token carrying the `gist` scope and
  every change syncs to one secret progress Gist (unlisted, but open to anyone with its link). The token stays in this browser's
  `localStorage` so sync continues across visits. GitHub's scope covers every Gist in the
  account, and any script on the app's origin can read local storage, so the Data page
  explains the trade-off before connection. See [SECURITY.md](../SECURITY.md).
  When the Gist and this device hold unrelated progress on connecting, nothing syncs until the
  learner has chosen, on the Data page, which copy to keep.

On load, the app compares its `localStorage` copy with those in IndexedDB, the linked file and the
GitHub Gist, after first paint so the UI stays instant.

## Comparing and merging copies

Copies are compared by the changes they hold, not by their times, as clocks differ and two devices can
both practise between syncs (`src/core/versions.js`). Each time the app opens it takes a new random id,
and `versions` counts the changes saved under each id. It says nothing about the device.

- If one copy includes the other's changes, it replaces it.
- If each holds changes the other lacks, they are merged (`src/core/merge-progress.js`).
- `epoch` goes up when the learner resets, restores a backup or chooses which copy to keep. The higher epoch
  replaces the other copy, even one with later practice, so what was thrown away does not come back.
- A copy with no history never replaces one with some, unless it was reset.
- Progress saved without `versions` (v3 and before) is compared by `savedAt`. A reset made then replaces only copies last saved before it.
- On connecting to a Gist or linking a file that holds progress, the learner chooses which copy to keep, unless one was
  made from the other and neither has been reset, restored or chosen since. Then they are compared and merged like any others.

| Part | When merging |
| --- | --- |
| Skill cards | Whole, from the copy that asked the skill last. A miss stands over a right answer less than six hours later on another device |
| A card's `items` | The later answer to each, with the same rule for misses |
| Misses, misconceptions, mocks, aural tests, lessons taught, answer log | Both copies', without repeats, up to the usual limits |
| Streak and practice days | A day practised on either device counts |
| `totalAnswered`, `bestStreak`, `daysPracticed` | The larger. This can come out low, but counts nothing twice |
| `paceSince`, when practice at this grade and session length began | The later |
| `weeklyResults` | For each week and grade, the tally with more answers |
| Settings and lab notes | The latest change to each, by the counts in `changes` |
| `gradeHistory`, the recent results that move the grade | The latest answers of both copies, by time, less any from before a grade change cleared them. If only one copy has times, the longer list |
| `logAnswers` | The latest change, and off if there is no telling. Off deletes the log |

The result is the same whichever copy is first, so devices agree without sending it back and forth.

The app reads the linked file and the browser's storage again before saving to them, in case another device or tab
has. Two devices that send to the Gist at the same moment can overwrite each other there, but each keeps its own
copy, and the next sync merges them. A linked file in a synced folder is the same.

The app never saves over a Gist or linked file it can't read: one that isn't JSON, holds something other than
progress (no `srs` or `boxes`), or was saved by a newer version, or an answer from GitHub that is incomplete.
Syncing or saving to that file stops, the learner is told what to do, and progress goes on being saved in the browser.
A Gist or file with nothing in it is filled.

State is **versioned** (`stateVersion`). On load, legacy data is run forward through a
migration pipeline to the current shape, so a returning learner never loses progress:

| Version | Shape | Migration |
| --- | --- | --- |
| v1 (legacy, no `stateVersion`) | `{ boxes: {id:int}, lastSeen: {id:ts}, streak, settings:{sound,grade} }` | → v2 |
| v2 | `{ stateVersion:2, srs: {topicId: Card}, streak, bestStreak, daysPracticed, totalAnswered, settings }` | the Leitner box and `lastSeen` become an SRS `Card`; box (the real progress) and scheduling are preserved → v3 |
| v3 | `{ stateVersion:3, savedAt, srs: {objectiveId: Card}, legacyTopicSrs, labNotes, misses, misconceptionLog, answerLog, streak, bestStreak, daysPracticed, lastDay, practiceDays, paceSince, totalAnswered, answersToday, weeklyResults, settings:{sound,grade,mode,reducedMotion,theme,gradeChosen,sessionLength,midi,autoGrade,auralInitial,logAnswers,gradeSuggestionDismissed,backlogNoteHidden} }` | per-topic cards move to `legacyTopicSrs` and seed one card per objective (a topic with several objectives shares its evidence between them). New settings default in when state is loaded, so older v3 data needs no separate migration → v4 |
| **v4 (current)** | v3 with `versions`, `epoch` and `changes` | `versions` starts from `savedAt`. It is kept under new keys in `localStorage` (`mtt.progress`) and IndexedDB, so a tab left open with an older version can't save over it. What such a tab saves is taken in, and the old copies are then deleted. An older version of the app asks to be reloaded rather than save over v4 progress |

`weeklyResults` (`src/core/trends.js`) keeps the last 12 weeks that have any answers: for each
grade practised, the number of answers, the credit earned, and how many skills were
secure before and after. A level check changes only the secure skills.
It starts empty for progress saved without it, as a skill's card holds only running totals.

`answerLog` (`src/core/answer-log.js`) is empty unless the learner turns on `settings.logAnswers`, under "Your data". It then keeps the last 3,000 practice and level check answers, oldest first, one text row each, with second goes marked as such: when,
which skill and items, how it went, and the skill's box and wait beforehand. Practice
never reads it. It is there to judge the review rules by, with `node scripts/answer-log.mjs <backup.json>`.
When full it takes about 300 KB. Turning the setting off deletes it. A log in saved progress without the setting is
ignored on loading, and removed at the next save. Backups already made, and earlier revisions of a Gist, are not changed.
Like every setting, this one comes with whichever copy of the progress is kept, so restoring a backup made with it on, or syncing
a newer copy from a device where it was on, turns it back on with that copy's log.

`gradeHistory` holds the last 20 results at each grade, 1 or 0, and `gradeHistoryTimes` when the latest of them were given, in
milliseconds since 1970, negative for a wrong answer. `gradeHistoryCleared` is when choosing a grade, or undoing a move, last dropped a grade's results. Times that don't
match the end of the results are dropped, as a version of the app that doesn't write them adds results without.

Each card's `items` holds when each item of the skill was last asked, in minutes since 1970,
negative if it was got wrong: `{ "term:adagio": 29453760 }`. `src/core/practice-items.js` names
the items and `src/core/item-memory.js` reads them. Cards saved without `items` start with
none, and one that already had enough answers to be secure gets `confirmedBefore` with its next
answer. For a rule, that keeps it secure whatever share of its items has come up. A list to learn, such as terms, still needs half of them right. All the items of every
grade together take under 200 KB.

Each card's `evidence` and `earned` are totals over every answer. `recentEvidence` and `recentEarned` are the same sums with older answers
fading out, and `srs.recentAccuracy` reads them. `recentAsOf` is the `evidence` they go with. If it differs, because the card was saved without them or
answered in an older copy of the app, they start again from the lifetime accuracy, with the weight of five answers at most.

Each card's `recent` has a digit for each of the last seven days the skill was asked: 1 if that day's first answer
was right, 0 if it was a miss. A day whose first answer was right only with help is left out. `srs.isStuck` reads it. Cards saved
without it start with none.

Resilience: corrupt or unreadable stored data falls back to clean defaults; imported
backups are parsed, validated (clear error messages on a bad file) and migrated; partial
or hand-edited state is merged onto defaults so no key is ever missing.
