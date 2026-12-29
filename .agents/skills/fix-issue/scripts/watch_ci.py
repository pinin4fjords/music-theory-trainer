#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""Wait for CI on a PR's current head commit and print one verdict line.

Usage: watch_ci.py <PR number>, from inside the repo
Exit status is 0 only for GREEN.
"""

import json
import subprocess
import sys
import time
from datetime import datetime, timezone

POLL = 15
# GitHub can go on reporting the old commit for a while after a push.
SETTLE = 45
NO_CHECKS_AFTER = 120
STALLED_AFTER = 600
GIVE_UP_AFTER = 1800
PASSED = {"SUCCESS", "SKIPPED", "NEUTRAL"}

if len(sys.argv) != 2:
    sys.exit(__doc__)
PR = sys.argv[1]


def finish(verdict, *details):
    print(verdict)
    for detail in details:
        print("  " + detail)
    sys.exit(0 if verdict.startswith("GREEN") else 1)


def read_pr():
    result = subprocess.run(
        [
            "gh",
            "pr",
            "view",
            PR,
            "--json",
            "state,mergeable,headRefOid,statusCheckRollup",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    return json.loads(result.stdout) if result.returncode == 0 else None


def outcome(check):
    if check["__typename"] == "StatusContext":
        return None if check["state"] in ("PENDING", "EXPECTED") else check["state"]
    return check["conclusion"] if check["status"] == "COMPLETED" else None


def describe(check):
    name = check.get("name") or check.get("context")
    return f"{name}: {outcome(check) or 'running'} {check.get('detailsUrl') or check.get('targetUrl') or ''}"


def running_for(check):
    started = check.get("startedAt") or "0001"
    if outcome(check) or started.startswith("0001"):
        return 0
    began = datetime.fromisoformat(started.replace("Z", "+00:00"))
    return (datetime.now(timezone.utc) - began).total_seconds()


start = time.monotonic()
head = None
passed_last_time = 0
while time.monotonic() - start < GIVE_UP_AFTER:
    pr = read_pr()
    if pr is None:
        time.sleep(POLL)
        continue
    settling = time.monotonic() - start < SETTLE
    if head is None or settling:
        head = pr["headRefOid"]
    checks = pr["statusCheckRollup"] or []
    if pr["state"] != "OPEN":
        finish(f"NOT_OPEN {pr['state']}")
    if pr["headRefOid"] != head:
        finish(f"SUPERSEDED {head} by {pr['headRefOid']}")
    if settling:
        time.sleep(POLL)
        continue
    if pr["mergeable"] == "CONFLICTING":
        finish(f"CONFLICT {head}")
    failed = [c for c in checks if outcome(c) and outcome(c) not in PASSED]
    if failed:
        finish(f"FAILED {head}", *map(describe, failed))
    if not checks and time.monotonic() - start > NO_CHECKS_AFTER:
        finish(f"NO_CHECKS {head}")
    stalled = [c for c in checks if running_for(c) > STALLED_AFTER]
    if stalled:
        finish(f"STALLED {head}", *map(describe, stalled))
    # A second workflow can register after the first finishes, so the same full
    # set has to pass on two polls running.
    all_passed = bool(checks) and all(outcome(c) for c in checks)
    if (
        all_passed
        and passed_last_time == len(checks)
        and pr["mergeable"] == "MERGEABLE"
    ):
        finish(f"GREEN {head}", *map(describe, checks))
    passed_last_time = len(checks) if all_passed else 0
    time.sleep(POLL)
finish(f"TIMED_OUT {head}")
