# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""The notes heard in a printed score, and an excerpt's bars as the app prints them."""

import re
from collections import Counter, defaultdict
from fractions import Fraction

import build
import rules
import score_read
import score_text


def midi(n):
    return 12 * (n[2] + 1) + rules.MAJOR_STEPS[n[0]] + n[1]


def staff_bars(movement, staff, bars):
    """{voice: its events} for each (start, length) in `bars`."""
    out = []
    for at, length in bars:
        voices = {}
        for voice, rows in movement.bar_rows(staff, at, length):
            try:
                written = [score_read.written_events(rows, at, length)]
            except score_read.Unprintable:
                written = [score_read.written_events(lane, at, length) for lane in score_read.lanes(rows)]
            for lane, events in enumerate(written):
                if events and any(e.get("n") for e in events):
                    voices[voice, lane] = events
        out.append(voices)
    return out


def tied_on(e):
    return e["n"] if e.get("tie") else e.get("tied", [])


def sounds(staff, start, end, earlier):
    """(onset, length, midi), in semibreves from `start`, for each note heard in a staff's
    bars: a tie makes one note, one tied from before the start is left out and none passes
    the end."""
    notes, waiting = [], defaultdict(list)  # (moment, pitch) -> the notes tied on to there, None if from before the start
    for e in earlier:
        for n in tied_on(e):
            waiting[e["at"] + e["ticks"], midi(n)].append(None)
    for e in sorted((e for bar in staff for v in bar.values() for e in v if e.get("n")), key=lambda e: e["at"]):
        stop = e["at"] + e["ticks"]
        for n in e["n"]:
            tied = waiting[e["at"], midi(n)]
            if tied:
                # A unison two voices hold is one tie to both, unless each has its own.
                note = tied.pop() if len(tied) > 1 else tied[0]
                if note:
                    note[1] = max(note[1], stop)
                else:
                    e.setdefault("carried", []).append(n)
            else:
                note = [e["at"], stop, midi(n)]
                notes.append(note)
            if n in tied_on(e):
                waiting[stop, midi(n)].append(note)
    return sorted({(a - start, min(b, end) - a, m) for a, b, m in notes if a < end})


def heard(movement, names):
    """Every note of a movement as (start, length, midi, index in `names`) in quarter
    notes, and the numbers of the bars that can't be written out."""
    notes, unwritten = [], set()
    end = sum(movement.columns[-1])
    for i, name in enumerate(names):
        if name not in movement.staves:
            continue
        bars = []
        for column in movement.columns:
            try:
                bars += staff_bars(movement, movement.staves[name], [column])
            except score_read.Unprintable:
                unwritten |= {n for n, bar in movement.bars.items() if bar[0] == column[0]}
        for at, length, pitch in sounds(bars, Fraction(0), end, []):
            notes.append((at, length, pitch, i))
    return notes, unwritten


def main_staves(movements):
    """The staves with a line of their own, in order: one with hardly a note, or named as
    one, is an alternative or a part divided for a moment."""
    counts = Counter()
    for m in movements:
        for name, staff in m.staves.items():
            if re.search(r"ossia|cutaway", staff.at("name", Fraction(0)) or "", re.I):
                continue
            counts[name] += sum(row[2] == "note" for rows in staff.voices.values() for row in rows)
    return [name for name in sorted(counts, key=int) if counts[name] >= max(counts.values()) / 100]


def notation(movement, names, first, last, stop=None):
    """Bars first..last of the staves in `names`, as content/score-reading.js reads them,
    their (start, length, midi, index in `names`) heard up to `stop`, in quarter notes from
    the start, and how each stave is marked to be played."""
    if last not in movement.bars:
        raise score_read.Unprintable("its printed score has fewer bars")
    bars = [movement.bars[n][:2] for n in range(first, last + 1)]
    start, end = bars[0][0], sum(bars[-1])
    if stop is not None:
        end = start + stop
    before = [column for column in movement.columns if column[0] < start][-1:]
    staves, notes, played = [], [], []
    for i, name in enumerate(names):
        staff = movement.staves.get(name)
        if not staff:
            continue
        found = staff_bars(movement, staff, bars)
        earlier = [e for bar in staff_bars(movement, staff, before) for v in bar.values() for e in v if e.get("n")]
        notes += [(4 * at, 4 * length, pitch, i) for at, length, pitch in sounds(found, start, end, earlier)]
        clef = score_read.clef_of(staff.at("clef", start))
        changes = [(at, score_read.clef_of(c)) for at, c in staff.state["clef"] if start < at < sum(bars[-1])]
        if None in [clef, *(c for _, c in changes)]:
            raise score_read.Unprintable("clef")
        if any(start < at < sum(bars[-1]) and value != staff.at("key", start) for at, value in staff.state["key"]):
            raise score_read.Unprintable("key change")
        played.append(rules.articulation_of(marks(found, end) or "-"))
        # A clef for the next bar is printed before its bar line.
        inside = [[(t, c) for t, c in changes if at < t <= at + length] for at, length in bars]
        staves.append({
            "name": printed_name(staff.at("name", start) or ""),
            "clef": clef,
            "key": int(float(staff.at("key", start) or 0)),
            "music": " | ".join(score_text.bar_text(upper_first(bar), cs) for bar, cs in zip(found, inside)),
        })
    return staves, sorted(notes), played


def marks(bars, end):
    """A mark (rules.ARTICULATION_MARKS) for each moment before `end` that a stave strikes a note."""
    lines, slurs, struck = defaultdict(list), [], defaultdict(bool)
    for bar in bars:
        for i, events in enumerate(upper_first(bar)):
            lines[i] += events
    for line in lines.values():
        open_slurs, tied = [], False
        for e in line:
            for way in sorted(e.get("slur", []), reverse=True):
                if way == -1:
                    open_slurs.append(e["at"])
                elif open_slurs:
                    slurs.append((open_slurs.pop(), e["at"]))
                elif not any(start == 0 for start, _ in slurs):
                    slurs.append((0, e["at"]))
            if e.get("n") and not tied and not e.get("carried") and e["at"] < end:
                struck[e["at"]] |= any(mark.startswith("staccat") for mark in e.get("art", []))
            tied = "tie" in e
        slurs += [(at, end) for at in open_slurs[-1:]]
    return "".join(rules.ARTICULATION_MARKS[any(a <= at <= b for a, b in slurs), struck[at]] for at in sorted(struck))


def printed_name(name):
    """A part's name without an editor's bracket or a final stop, in lower case but its first letter."""
    name = re.sub(r"\s*\(.*$", "", name).strip().rstrip(".")
    return name.capitalize() if len(name) > 4 and name.isupper() else name


def upper_first(voices):
    """A bar's voices in the order they are printed: by how high they lie."""
    height = lambda v: sum(n[2] * 7 + n[0] for e in v for n in e.get("n", [])) / sum(len(e.get("n", [])) for e in v)
    return sorted(voices.values(), key=height, reverse=True)


ROLE = list(build.VOICE)  # by the number the scan gives each voice


def roles_by_sound(parts, wanted):
    """Which of the scan's voices each of `parts`, a set of notes, is, or None for one the
    scan left out as a copy of another. The scan orders a LilyPond score's staves by which
    has a note first, which need not be how they are printed."""
    left = {role: {note[:3] for note in wanted if note[3] == n} for n, role in enumerate(ROLE)}
    roles, taken = [], set()
    for part in parts:
        role = next((r for r in ("melody", "bass") if r not in taken and part and part == left[r]), None)
        if role:
            taken.add(role)
        elif part <= left["inner"]:
            role = "inner"
        roles.append(role)
    return roles


def engrave(job):
    """{id: (staves, voices or None, how the melody is marked to be played, fault or None)}
    for the excerpts taken from one score. `voices` are given only where they are not the
    usual ones for that many staves."""
    path, excerpts = job
    is_xml = path.endswith(".mxl")
    if is_xml:
        import musicxml_rows

        movements = musicxml_rows.movements(path)
        names = main_staves(movements)
    else:
        movements = score_read.movements(path)
        for m in movements:
            # The scan of a LilyPond score numbers its bars by their order.
            upbeat = m.columns[0][0] == 0 and m.columns[0][1] < m.columns[-1][1] and len(m.columns) > 1 and m.columns[0] not in [b[:2] for b in m.bars.values()]
            m.bars = {n: column for n, column in enumerate(m.columns, 0 if upbeat else 1)}
    out = {}
    for ex in excerpts:
        movement = movements[ex["from"]["movement"] - 1]
        printed = names if is_xml else main_staves([movement])
        if ex["from"]["staves"] == "piano":
            printed = printed[1:]
        stop = Fraction(ex["stop"], 4 * build.TPQ) if "stop" in ex else None
        try:
            staves, notes, played = notation(movement, printed, ex["first"], ex["last"], stop)
        except score_read.Unprintable as why:
            out[ex["id"]] = None, None, None, str(why)
            continue
        parts = [{(build.tick(a), build.tick(a + b) - build.tick(a), midi) for a, b, midi, i in notes if i == n} for n in range(len(printed))]
        wanted = {tuple(note) for note in ex["n"]}
        usual = rules.roles(len(printed))
        voices = usual if is_xml else roles_by_sound(parts, wanted)
        heard = {(*note, ROLE.index(role)) for part, role in zip(parts, voices) if role for note in part}
        if heard != wanted:
            out[ex["id"]] = None, None, None, f"sounds otherwise in {len(heard ^ wanted)} notes"
            continue
        out[ex["id"]] = staves, None if voices == usual else voices, played[voices.index("melody")], None
    return out
