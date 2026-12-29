# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""Finds the eight-bar tunes and piano passages that a Grade 1 to 5 extract can print.

A tune is on one stave of any score, a note at a time. It starts a phrase, keeps to the
notes of the key its signature names, and closes on the key note. Piano music is the top
stave's tune over the lowest stave, where that is in the bass clef and closes there too. src/content/generators/extract-real.js decides what each grade can read."""

import re

import rules
import score_read
import score_text

BARS = 8
METRES = {"2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "6/8", "9/8", "12/8", "6/4", "9/4", "4/8", "6/16", "9/16", "12/16", "5/4", "7/8", "5/8", "7/4"}
FEWEST_NOTES = 16
MOST_REST = 0.25
HELD = 0.25  # semibreves: a phrase ends on a note at least a crotchet long
FIFTHS = [3, 0, 4, 1, 5, 2, 6]  # F C G D A E B, as steps from C
INSTRUMENTS = [("viola", r"^viola\b(?! d)|^bratsche"), ("cello", r"^(violon)?cello\b"), ("violin", r"^viol(in|ino|on|ine)s?\b|^vln"), ("flute", r"^fl(ute|auto|auto traverso)\b"), ("oboe", r"^oboe\b"), ("bassoon", r"^(bassoon|fagotto)\b")]
ALONE = [("violin", r"solo violin|violin solo"), ("cello", r"cello solo|solo cello"), ("flute", r"flute solo|solo flute")]


def instrument_of(name, work, is_alone):
    """The instrument a stave is for, where its name or a solo's title settles it."""
    if is_alone:
        return next((i for i, words in ALONE if re.search(words, work, re.I)), None)
    return next((i for i, words in INSTRUMENTS if re.search(words, name.strip(), re.I)), None)


def fifths(n):
    """How far round the circle of fifths a written note is from C."""
    return FIFTHS.index(n[0]) - 1 + 7 * n[1]


def close(notes, key):
    """"major" or "minor" where the notes end on that key note and keep to its scale, with
    either form of a minor key's 6th and 7th."""
    home = [fifths(n) - key for n in notes]
    if home[-1] == 0 and all(-1 <= f <= 5 for f in home):
        return "major"
    if home[-1] == 3 and all(-1 <= f <= 5 or f in (6, 8) for f in home):
        return "minor"
    return None


def lines(movement, work, number):
    found = []
    staves = list(movement.staves.values())
    known = {}

    def bar(k, n):
        """One stave's bar as its events, or None where it can't be written as one part."""
        if (k, n) not in known:
            at, length, _ = movement.bars[n]
            try:
                known[k, n] = movement.bar_voices(staves[k], at, length)
            except score_read.Unprintable:
                known[k, n] = None
        return known[k, n]

    names = work.get("names") or []
    for k, staff in enumerate(staves):
        for first in sorted(movement.bars):
            span = range(first, first + BARS)
            if any(n not in movement.bars or bar(k, n) is None for n in span):
                continue
            tune = [e for n in span for e in bar(k, n)]
            if not is_tune(tune, bar(k, first - 1) if first - 1 in movement.bars else []):
                continue
            try:
                starts, length, metre = movement.span(first, first + BARS - 1)
                printed = [movement.staff_bars(staff, starts, length)]
            except score_read.Unprintable:
                continue
            if metre not in METRES:
                continue
            mode = close([e["n"][0] for e in tune if e.get("n")], printed[0]["key"])
            if not mode:
                continue
            name = names[k] if len(names) == len(staves) else staff.at("name", starts[0]) or ""
            instrument = instrument_of(name, work["work"], len(staves) == 1)
            entry = {
                **{f: work[f] for f in ("composer", "lifespan", "provenance")},
                "work": work["work"] + (f", movement {number}" if number else ""),
                "part": k, "first": first, "metre": metre,
                "tempo": rules.tempo_of(rules.direction(movement.tempo(starts[0])), None),
            }
            found.append({**entry, **({"instrument": instrument} if instrument else {}), "staves": [score_text.staff_text(printed[0])]})
            low = len(staves) - 1
            if k or not low or any(bar(low, n) is None for n in span):
                continue
            try:
                bass = movement.staff_bars(staves[low], starts, length)
            except score_read.Unprintable:
                continue
            notes = [e["n"][0] for n in span for e in bar(low, n) if e.get("n")]
            if bass["clef"] == "bass" and bass["key"] == printed[0]["key"] and len(notes) >= BARS and close(notes, bass["key"]) == mode:
                found.append({**entry, "staves": [score_text.staff_text(printed[0]), score_text.staff_text(bass)]})
    return found


def is_tune(events, before):
    """Whether these events are a tune with a phrase's start and end."""
    notes = [e for e in events if e.get("n")]
    if len(notes) < FEWEST_NOTES or any(len(e["n"]) > 1 for e in notes) or not events[0].get("n"):
        return False
    if before is None or before and before[-1].get("n") and ("tie" in before[-1] or before[-1]["ticks"] < HELD):
        return False
    if "tie" in notes[-1] or notes[-1]["ticks"] < HELD:
        return False
    total = sum(e.get("ticks", 0) for e in events)
    return sum(e["ticks"] for e in events if not e.get("n") and "ticks" in e) <= MOST_REST * total
