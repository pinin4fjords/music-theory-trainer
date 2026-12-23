---
name: fix-issue
description: Take GitHub issues on this repo from report to a reviewed, CI-green pull request. Use whenever the user asks to fix, tackle, address, do or validate an issue, by number, URL or description ("tackle 319", "address the easiest issue", "do 326 and anything related"), and also when they name no issue at all ("what should we fix next?", "pick the most useful issue and do it"), in which case it chooses the most useful unclaimed issue or linked group. Runs the simplify skill on every PR. Leaves the PR open unless the user explicitly asks for a merge.
argument-hint: "[issue number(s) or URL(s)] [merge]"
---

# Fix an issue

Turn an issue, or a linked group of issues, into one complete PR that has been
through `simplify` and is green in CI. Then stop, unless a merge was asked for.

**What invoking this skill authorises:** a worktree, commits, a push of the new
branch, opening the PR, and further commits to get that PR green. That covers any
standing rule to have a plan approved before pushing or fixing CI, so don't stop
to ask for those steps.

**What it does not authorise: merging.** Merge only if the user asked for it in
this piece of work ("merge", "admin merge on green"). Permission given in an
earlier session, including any recorded in memory, was for that session's PRs.
"Watch to green" or "get it to green" is not a request to merge.

Make design decisions yourself and report them at the end. Ask only when the
answer changes what gets built and neither the issue nor the code settles it.

## 1. Choose the work

Start with the claim check, even when the user named the issue. Several sessions
and outside contributors work on this repo at once.

```bash
python3 .claude/skills/fix-issue/scripts/open_issues.py
```

It fetches, then lists each open issue with its labels, the open issues linked
to it, and any claim: an open PR, a worktree or an unmerged branch.

- **Issue named and unclaimed:** take it.
- **Issue named but claimed:** say who has it and stop before duplicating the
  work; there is no need to check the premise. If an open PR covers it, offer to
  review that PR instead. A PR from a fork may have no CI until the maintainer
  approves the run: say so, and don't approve it yourself.
- **No issue named:** choose from the unclaimed ones, using the order below. Say
  what you picked and why in a sentence or two, then carry on without waiting.
  If the user only asked which to do, answer and stop.

Judge usefulness by what a learner preparing for an exam gains:

1. The app teaches or marks something wrong, or gives the answer away.
2. Something in everyday practice is broken or unreadable.
3. Questions ask for things not yet taught, or syllabus content is missing.
4. Friction and clutter on screens used every session.
5. New capabilities, then internal tooling.

Within a level, prefer the wider reach and the clearer "done when". Pass over
issues that are speculative, labelled `stretch`, or need an answer from a person.
If the user asked for the easiest issue, rank by effort instead.

**Grouping.** Take linked issues together when they share a root cause in the
code (a shared symptom is not enough), edit the same few files, or regenerate the
same data (separate PRs there would only conflict). Read the candidates' bodies before deciding, because titles mislead.
Keep an issue out if the PR would then need two unrelated descriptions, or if it
could open up much more work than the rest. "And anything related" follows the
same test. If one issue is too big for one complete PR, split it into PRs that
each stand alone, and say so up front.

## 2. Set up a worktree

```bash
git worktree add ../music-theory-trainer-<slug>-<N> -b <fix|feat>/<slug>-<N> origin/main
cd ../music-theory-trainer-<slug>-<N>
ln -s ../music-theory-trainer/node_modules node_modules
```

Branch from `origin/main`, as the main checkout is often behind. End both names
with the issue number, or every number for a group (`-326-278`), because that is
how other sessions see the claim. If `package-lock.json` differs from the main
checkout's, run `npm ci` in the worktree instead of linking.

## 3. Check the premise

Read the issue with its comments, then reproduce the problem in the new worktree
before changing anything. Issues here are often partly wrong: some were already
half fixed, some had the wrong cause, and one proposed a library that turned out
not to suit. Look for the same fault elsewhere too, since a reported claim or bug
has often had siblings in other files.

- For generated questions, measure. This draws 300 from one objective as JSON
  lines (with part of an id, it lists the matches). Count how often the problem
  occurs, and keep the number to compare with after the fix:

  ```bash
  node .claude/skills/fix-issue/scripts/sample_questions.mjs harmony.tonic-triad.identify.g1
  ```

- For layout, take a "before" screenshot.
- If the premise fails, don't build something anyway. Report the evidence and
  recommend closing or rescoping. Show the user any issue comment before posting,
  and remove the worktree.

## 4. Build it

Read `CONTRIBUTING.md` first: it says where each kind of content, table and
test belongs. If you have project memory, read its feedback notes too. The points
most often missed:

- Fix the cause for every grade and generator it affects, not just the example
  in the issue. Scope comes from the per-grade tables, which follow the syllabus;
  sample papers only show how things are asked.
- Use sources for facts only. Wording and examples must be original, and the exam
  board is never named in prose (links to its documents are fine).
- Look up any musical or syllabus fact while you work, primary source first, and
  record it in `FACT-CHECK.md`. Drop a claim you can't source.
- Add a test that fails without the fix.
- Add an entry at the top of `CHANGELOG.md` under Unreleased, written for a
  learner, with the issue number. Update `README.md` if it describes what changed.

**Checks.** If other sessions or agents are working on the same machine, leave
the checks to CI and run at most the test file you are unsure about: parallel
suites have overloaded it before. Otherwise run `npm run lint`,
`npm run typecheck`, `npm run validate-content` and `npm test` side by side.

**Browser checks.** For anything visible, look at it at 390px, 820px (iPad
portrait) and desktop width, in light and dark. The app is used on an iPad.
Serve on a spare port (`node scripts/serve.mjs 8391`). Before running Playwright
locally, check that port 4173 is free (`lsof -nP -iTCP:4173 -sTCP:LISTEN`): the
config reuses any server already there, so you could be testing another
worktree's code. Delete temporary specs and stop your servers afterwards.

## 5. Simplify, before the PR

Commit locally, then invoke the `simplify` skill (the built-in one, not
`pinin4fjords:simplify`) with the target spelled out, because the session's
directory is usually the main checkout:

> the branch diff origin/main...HEAD in the worktree <absolute path>. Reviewers
> are read-only and must not run test suites.

This applies to every PR, however small. Its reviews have caught real bugs here,
not just untidiness.

When a change affects which questions are asked, how answers are marked or how
mock papers are put together, also start one independent adversarial reviewer at
the same time. Ask it to find cases where the change gives a wrong, leaked or
repeated answer. For a redesigned screen, have it judge the screenshots.

Wait for every reviewer before editing, as their findings overlap. Apply what is
worthwhile, note what you skipped and why, and rerun the checks. If the edits
were substantial, repeat your step 3 measurement.

## 6. Open the PR

Fetch and merge `origin/main` first if it has moved. `CHANGELOG.md` conflicts
almost every time, because each PR adds an entry at the top: keep both entries.
Rerun the checks if real code came in with the merge. Never rebase or force-push.

Before pushing, search the diff, commit messages and PR text for the exam
board's name, em dashes and conflict markers.

Push once, when it is ready, without a skip-CI marker. In the PR body:

- Put a closing keyword before each issue (`Closes #293. Closes #290.`), since
  GitHub ignores the later numbers in `Closes #293, #290`.
- Describe what the PR does now compared with `main`, not how it got there.
- Say where the issue's diagnosis was wrong, and name any part left undone.

## 7. Get CI green

Run this in the background and act on its verdict:

```bash
python3 .claude/skills/fix-issue/scripts/watch_ci.py <PR>
```

A normal run takes two to four minutes. Only `GREEN <sha>` means green.

| Verdict | What to do |
|---|---|
| `FAILED` | Read the failing log. Fix it if this branch caused it. |
| `CONFLICT` | GitHub runs no CI on a conflicting PR. Merge `origin/main`, push, watch again. |
| `NO_CHECKS` | CI never started: look for a skip-CI marker or a run awaiting approval. |
| `STALLED` | See which step hangs. Cancel and rerun once; if it hangs again, investigate. |
| `SUPERSEDED` | A newer commit was pushed. Watch again. |
| `TIMED_OUT` | No result in 30 minutes. Look at the run before watching again. |
| `NOT_OPEN` | Someone merged or closed the PR. Tell the user. |

Don't call a failure flaky on a hunch. Repeat the test on this branch and on a
clean `origin/main`, selecting it by name (line numbers shift after merges) and
with a different port for each. If `main` fails too, tell the user; fix it here
only if it blocks this PR.

## 8. Finish

**Without a merge request:** stop here. Leave the PR open and the worktree in
place, since review changes and changelog conflicts are likely.

**With one:** `main` has no branch protection, so GitHub will accept a merge on
red. Merge only the exact commit that was reported green:

```bash
gh pr merge <PR> --merge --match-head-commit <sha from GREEN>
```

If a conflict appears first, resolve it and wait for green again. Afterwards,
confirm the PR is merged and every issue is closed (this can lag a few seconds).
Check the worktree has nothing uncommitted or unmerged, then remove the
`node_modules` link, the worktree and the local branch. Fast-forward the main
checkout if it is clean.

**Report**, briefly:

- PR link and state: open and green at which commit, or merged
- What changed for a learner, with before and after numbers if you measured
- Where the issue was wrong or incomplete, and decisions worth knowing about
- What simplify changed, and anything you skipped
- Problems you found but didn't fix. Offer to file them, with drafts that use the
  repo's issue templates, after searching for duplicates.
