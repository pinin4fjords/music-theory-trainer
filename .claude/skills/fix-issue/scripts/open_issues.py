#!/usr/bin/env python3
"""List open issues with the open issues linked to them and who has claimed them.

A claim is an open PR that closes or names the issue, a worktree, or a remote
branch with commits not in origin/main, where the name ends in the issue number (or several: -326-278).
Run from anywhere inside the repo, or pass its path. Reads only, bar a git fetch.
"""

import json
import re
import subprocess
import sys

repo = sys.argv[1] if len(sys.argv) > 1 else "."


def run(*cmd):
    return subprocess.run(
        cmd, cwd=repo, check=True, capture_output=True, text=True
    ).stdout


def refs(text):
    return {int(n) for n in re.findall(r"(?:#|/issues/)(\d+)\b", text or "")}


def trailing_numbers(name):
    """The issue numbers a name ends in: fix/answer-contrast-326-278 gives both."""
    return {int(n) for n in re.search(r"(?:-\d+)*$", name)[0].split("-") if n}


run("git", "fetch", "--quiet", "--prune", "origin")
issues = json.loads(
    run(
        "gh",
        "issue",
        "list",
        "--state",
        "open",
        "--limit",
        "300",
        "--json",
        "number,title,labels,body,assignees,comments",
    )
)
prs = json.loads(
    run(
        "gh",
        "pr",
        "list",
        "--state",
        "open",
        "--limit",
        "100",
        "--json",
        "number,title,body,headRefName,author,isDraft,closingIssuesReferences",
    )
)
open_numbers = {i["number"] for i in issues}
claims = {n: [] for n in open_numbers}
links = {n: set() for n in open_numbers}


def claim(number, text):
    if number in claims:
        claims[number].append(text)


for pr in prs:
    closes = {i["number"] for i in pr["closingIssuesReferences"]}
    closes |= trailing_numbers(pr["headRefName"])
    who = f"PR #{pr['number']} by {pr['author']['login']}{' (draft)' if pr['isDraft'] else ''}"
    for n in closes:
        claim(n, who)
    for n in refs(pr["title"] + " " + (pr["body"] or "")) - closes:
        claim(n, f"mentioned in {who}")

for line in run("git", "worktree", "list", "--porcelain").splitlines():
    if line.startswith("worktree "):
        path = line.split(" ", 1)[1]
        for n in trailing_numbers(path):
            claim(n, f"worktree {path}")

for branch in run(
    "git", "branch", "-r", "--no-merged", "origin/main", "--format=%(refname:short)"
).split():
    for n in trailing_numbers(branch):
        claim(n, f"unmerged branch {branch}")

for issue in issues:
    n = issue["number"]
    for person in issue["assignees"]:
        claim(n, f"assigned to {person['login']}")
    text = " ".join([issue["body"] or "", *(c["body"] for c in issue["comments"])])
    for other in (refs(text) & open_numbers) - {n}:
        links[n].add(other)
        links[other].add(n)

for issue in issues:
    n = issue["number"]
    labels = ",".join(label["name"] for label in issue["labels"])
    print(f"#{n} {issue['title']} [{labels}]")
    if links[n]:
        print("    linked:  " + " ".join(f"#{o}" for o in sorted(links[n])))
    for text in claims[n]:
        print(f"    CLAIMED: {text}")
