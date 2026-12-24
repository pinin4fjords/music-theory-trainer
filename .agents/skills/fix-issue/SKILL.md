---
name: fix-issue
description: Take GitHub issues on this repo from report to a reviewed, CI-green pull request. Use whenever the user asks to fix, tackle, address, do or validate an issue, by number, URL or description ("tackle 319", "address the easiest issue", "do 326 and anything related"), and also when they name no issue at all ("what should we fix next?", "pick the most useful issue and do it"), in which case it chooses the most useful unclaimed issue or linked group. Puts every PR through a simplify review. Leaves the PR open unless the user explicitly asks for a merge.
---

# Fix an issue

Turn an issue, or a linked group of issues, into one complete PR that has been
through `simplify` and is green in CI. Then stop, unless a merge was asked for.

An issue reports one place where someone noticed a problem. The job is to fix the
problem, everywhere it occurs, so the same report can't come back about another
grade, topic or screen.

**What invoking this skill authorises:** assigning the issues to the user, a
worktree, commits, a push of the new branch, opening the PR, further commits to
get that PR green, fixing other faults found along the way (in that PR, or a
second one), and filing an issue for the rare one that has to wait (step 9).
Invoking it is the go-ahead for those steps, so don't stop to ask again.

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
python3 .agents/skills/fix-issue/scripts/open_issues.py
```

It fetches, then lists each open issue with its labels, the open issues linked
to it, and any claim: an assignee, an open PR, a worktree or an unmerged branch.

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

**Grouping.** Take issues together when they share a root cause in the code, are
cases of one wider problem (step 4), edit the same few files, or regenerate the
same data (separate PRs there would only conflict). Read the candidates' bodies
before deciding, because titles mislead. Keep an issue out if the PR would then
need two unrelated descriptions, or if it could open up much more work than the
rest. "And anything related" follows the same test. If one issue is too big for one complete PR, split it into PRs that
each stand alone, and say so up front.

## 2. Claim it and set up a worktree

Assign every issue you are taking to the user as soon as you have chosen, before
any investigation, so that other sessions and contributors see it is taken:

```bash
gh issue edit <N> [<N> ...] --add-assignee @me
```

Every session here assigns the same account, so an issue already assigned to the
user may belong to another session: treat it as claimed unless the user says
otherwise. If assigning fails for lack of permission, tell the user and carry on;
the branch name still marks the claim. Claim only what this piece of work covers,
and if you drop an issue without a PR, release it with
`gh issue edit <N> --remove-assignee @me`.

```bash
git worktree add ../music-theory-trainer-<slug>-<N> -b <fix|feat>/<slug>-<N> origin/main
cd ../music-theory-trainer-<slug>-<N>
ln -s "$(git worktree list --porcelain | sed -n '1s/^worktree //p')/node_modules" node_modules
```

Branch from `origin/main`, as the main checkout is often behind. End both names
with the issue number, or every number for a group (`-326-278`), because that is
how other sessions tell whose claim it is. If `package-lock.json` differs from the main
checkout's, run `npm ci` in the worktree instead of linking.

## 3. Check the premise

Read the issue with its comments, then reproduce the problem in the new worktree
before changing anything. Issues here are often partly wrong: some were already
half fixed, some had the wrong cause, and one proposed a library that turned out
not to suit.

- For generated questions, measure. This draws 300 from one objective as JSON
  lines (with part of an id, it lists the matches). Send them to a scratch file,
  as they run to hundreds of kilobytes, then print only a count of how often the
  problem occurs and an example or two. Keep the count to compare with later:

  ```bash
  node scripts/sample-questions.mjs harmony.tonic-triad.identify.g1 > <scratch>/before.jsonl
  ```

- For layout, take a "before" screenshot.
- If the premise fails, don't build something anyway. Report the evidence and
  recommend closing or rescoping. Show the user any issue comment before posting,
  then remove your assignment, and the worktree unless you are fixing fallout in
  it (step 4).

## 4. Find the whole problem

Do this before designing a fix, and treat the issue's own diagnosis and "done
when" as the minimum, not the scope.

1. **State the general problem** in one sentence that doesn't mention the
   issue's example. Keep asking what allowed it until the answer is a rule the
   app should always keep, or a mechanism that lets the fault in. For a question
   that is too easy or misleading, name the strategy that beats it, as a learner
   would use it.

   | Reported | Too narrow | The problem |
   |---|---|---|
   | Only one tonic triad choice starts on the key note | Those wrong answers are poor | A choice can be picked by matching the prompt, without the skill |
   | A rest's name can be found by matching its sign | Rest choices show signs | The same problem, by a different route |
   | Notes added with + ignore the key signature | The + button is wrong | Several pieces of code each decide how a line reads in a key |

2. **Search for every case**, by behaviour as well as by code. Look at the other
   callers of the faulty code, code that does the same job separately, and
   places with the same weakness but no shared code. Cover every grade, both
   clefs and modes, theory and aural, and each place questions appear: practice,
   teaching steps, extracts, placement and mock papers. For generated questions,
   write a check for the general problem and run it over every objective, not
   only the reported one. This lists all their ids:

   ```bash
   node scripts/sample-questions.mjs 2>&1 | tail -n +2
   ```

   Then look through the open issues again for other cases of it. Take in any
   that are unclaimed: assign them as in step 2, and add their numbers to the
   branch and worktree names (`git branch -m`, `git worktree move`).
   Leave claimed ones to whoever has them, and mention the overlap in the PR.

3. **Choose where to fix it.** Prefer the one place that makes the fault
   impossible, or a shared rule that every case uses, over the same patch in
   each. If a fix needs a special case for the reported topic, grade or string,
   the diagnosis is probably still too narrow. Where cases share a problem but no
   code, fix each one and let a shared test hold the rule.

**Where to stop searching.** Search for every case of that one problem, not for
faults in general, and don't build an abstraction for cases that don't exist. A
wider search may find only the reported case: say so, and keep the fix small. If
the whole problem is too big for one PR, split it as in step 1; don't fix the
reported case and leave the rest as a footnote.

**Fallout: fix it, don't file it.** Any other fault you confirm along the way,
at any step and whether or not it relates to the issue, is yours to fix in this
session. You have the context and a worktree open now; an issue costs someone
the whole investigation again, and has to be triaged, claimed and tracked. Being
unrelated, already on `main`, or outside the issue's "done when" is not a reason
to file.

- **Default: this PR**, as its own commit with a test where one makes sense, and
  a line in the PR body.
- **A second PR, in this session**, if the fix is sizeable and unrelated enough
  to make this one hard to review. Take it through the same steps, in its own
  worktree from `origin/main`.
- **An issue** only if it meets the test in step 9.

Search open issues for the fault first. If an unclaimed one covers it, assign it
and close it with the fix; if it is claimed, leave it to whoever has it. Fix
fallout from the fallout by the same rule.

## 5. Build it

Read `CONTRIBUTING.md` first: it says where each kind of content, table and
test belongs. If you have project memory, read its feedback notes too. The points
most often missed:

- Fix every case found in step 4. What each grade covers comes from the per-grade
  tables, which follow the syllabus; sample papers only show how things are asked.
- The exam board is never named in prose, though links to its documents are fine.
- Look up any musical or syllabus fact while you work, primary source first, and
  record it in `FACT-CHECK.md`. Drop a claim you can't source.
- Add a test that fails without the fix. Test the general rule across every
  objective, grade or screen it applies to, so that new content is held to it
  too, rather than only the example in the issue.
- Add an entry at the top of `CHANGELOG.md` under Unreleased, written for a
  learner, with the issue number. Update `README.md` and
  `docs/` where they describe what changed.

**Checks.** CI runs the full suites, so don't run them locally: no
`npm run check`, bare `npm test`, `npm run validate-content` or bare
`npm run test:e2e`, even just before the push. `CONTRIBUTING.md` asks for them,
but the green CI run in step 8 meets that. Locally, run only:

- the test files you add or are unsure about, by path
  (`npm test -- test/<name>.test.js`), including to see a new test fail without
  the fix
- `npm run lint` and `npm run typecheck`, once before the push. Leave these to CI
  too if other sessions or agents are working on the same machine.

**Browser checks.** For anything visible, look at it at 390px, 820px (iPad
portrait) and desktop width, in light and dark. The app is used on an iPad.
Use a port of your own, as other worktrees may be serving:
`node scripts/serve.mjs 8391`, or `PORT=8392 npm run test:e2e -- e2e/<name>.spec.js`.
Delete temporary specs and stop your servers afterwards.

## 6. Simplify, before the PR

Commit locally, then review the branch. In Claude Code, invoke the built-in
`simplify` skill (not a plugin's). In an agent without one, do the same review
yourself, with parallel read-only reviewers if you have them, from four angles:

- **Reuse:** new code that repeats something the repo already has
- **Simplification:** redundant state, copy-paste, needless nesting, dead code
- **Efficiency:** wasted or repeated work
- **Altitude:** a symptom patched where the underlying mechanism should change,
  or a case of the general problem left unfixed. Give this reviewer your
  one-sentence statement from step 4 and ask it to look for cases you missed.

Spell out the target either way, because the session's directory is usually the
main checkout:

> the branch diff origin/main...HEAD in the worktree <absolute path>. Reviewers
> are read-only and must not run test suites.

This applies to every PR, however small. Its reviews have caught real bugs here,
not just untidiness.

When a change affects which questions are asked, how answers are marked or how
mock papers are put together, also start one independent adversarial reviewer at
the same time. Ask it to find cases where the change gives a wrong, leaked or
repeated answer. For a redesigned screen, have it judge the screenshots.

Wait for every reviewer before editing, as their findings overlap. Apply what is
worthwhile, including confirmed faults outside the issue's scope (step 4,
fallout), and note what you rejected and why. If the edits were substantial,
repeat your step 3 measurement.

## 7. Open the PR

Fetch and merge `origin/main` first if it has moved. `CHANGELOG.md` conflicts
almost every time, because each PR adds an entry at the top: keep both entries.
Then lint and type check as in step 5, and leave the suites to CI. Never rebase
or force-push.

Before pushing, search the diff, commit messages and PR text for the exam
board's name, em dashes and conflict markers.

Push once, when it is ready, without a skip-CI marker. In the PR body:

- Put a closing keyword before each issue (`Closes #293. Closes #290.`), since
  GitHub ignores the later numbers in `Closes #293, #290`.
- Describe what the PR does now compared with `main`, not how it got there.
- State the general problem and every place it was fixed, not only the reported
  one. Say where the issue's diagnosis was wrong or too narrow, and name any part
  left undone.
- List the fallout fixed alongside it, a line each, under its own heading.

## 8. Get CI green

Run this in the background and act on its verdict:

```bash
python3 .agents/skills/fix-issue/scripts/watch_ci.py <PR>
```

A normal run takes two to four minutes. Only `GREEN <sha>` means green.

| Verdict | What to do |
|---|---|
| `FAILED` | Read the failing log. Fix it if this branch caused it, rerunning only the failing test locally, then push and watch again. |
| `CONFLICT` | GitHub runs no CI on a conflicting PR. Merge as in step 7, push, watch again. |
| `NO_CHECKS` | CI never started: look for a skip-CI marker or a run awaiting approval. |
| `STALLED` | See which step hangs. Cancel and rerun once; if it hangs again, investigate. |
| `SUPERSEDED` | A newer commit was pushed. Watch again. |
| `TIMED_OUT` | No result in 30 minutes. Look at the run before watching again. |
| `NOT_OPEN` | Someone merged or closed the PR. Tell the user. |

Don't call a failure flaky on a hunch. Repeat the test on this branch and on a
clean `origin/main`, selecting it by name (line numbers shift after merges) and
with a different `PORT` for each. If `main` fails too, it is fallout: fix it as in
step 4, and tell the user.

## 9. File only what has to wait

Most sessions should file nothing. First go back over what turned up (the wider
search, reviewers' findings, tests that fail on `main`) and fix whatever step 4
says to fix. This applies when the premise failed too: a real fault found while
checking it still gets its PR.

File an issue only when the fix can't be finished in this session, because:

- it needs a decision or information only a person can give, or
- it is a project of its own, such as a new capability or a redesign, not merely
  a fix that touches more files.

"Out of scope", "unrelated" and "pre-existing" don't qualify. If you are unsure,
fix it. Don't leave a confirmed fault only in the PR text or the report, because
nobody picks work from there. When you do file:

- Give the reason it had to wait.
- File only what you confirmed by reproducing it or reading the code. Leave out
  matters of taste, and review suggestions you rejected on their merits.
- Search open and closed issues first
  (`gh issue list --state all --search "<keywords>"`). If one covers it, don't
  file another; give its number in the report, with any new evidence.
- One issue per root cause, not per symptom.
- Follow the closest template in `.github/ISSUE_TEMPLATE/`, filling in its
  required fields as headings and adding its labels with `--label`, as `gh`
  doesn't apply them. If none fits, write a plain issue.
- Make it stand alone for someone who wasn't in the session: what happens, how to
  reproduce it, where in the code, any measurements, and what "done" looks like.
  Link the PR or issue you were working on.
- The repo is public. Don't put a security weakness or private details in an
  issue; tell the user instead.

## 10. Finish

**Without a merge request:** stop here. Leave the PR open and the worktree in
place, since review changes and changelog conflicts are likely.

**With one:** `main` has no branch protection, so GitHub will accept a merge on
red. Merge only the exact commit that was reported green:

```bash
gh pr merge <PR> --merge --match-head-commit <sha from GREEN>
```

If a conflict appears first, treat it as `CONFLICT` above. Afterwards,
confirm the PR is merged and every issue is closed (this can lag a few seconds).
Check the worktree has nothing uncommitted or unmerged, then remove the
`node_modules` link, the worktree and the local branch. Fast-forward the main
checkout if it is clean.

**Report**, briefly:

- PR link and state: open and green at which commit, or merged
- What changed for a learner, with before and after numbers if you measured
- The general problem, where you searched for it, and which cases you found
- Where the issue was wrong or incomplete, and decisions worth knowing about
- What simplify changed, and anything you skipped
- The fallout you fixed, and in which PR
- Any issue you filed in step 9, with a link and why it couldn't be fixed now, and
  any claimed ones that already covered a problem you found
