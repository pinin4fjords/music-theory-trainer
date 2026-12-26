"""Reads a MusicXML score as the rows ly_score.ly logs from a LilyPond one, so that
score_read.Movement reads both alike.

movements(path) gives a score_read.Movement for each movement of a .mxl file, with
the `numeral` printed over it, if any. A movement starts where the bar numbers go back
to 0 or 1. Moments are in semibreves
from the start of the movement. What the rows can't say is logged as "odd", with a
reason, and no passage is cut across it."""

import re
import xml.etree.ElementTree as ET
from fractions import Fraction

import build
import rules
import score_read

LOG = {"breve": -1, "whole": 0, "half": 1, "quarter": 2, "eighth": 3, "16th": 4, "32nd": 5, "64th": 6, "128th": 7}
CLEF = {("G", "2"): "clefs.G -2", ("F", "4"): "clefs.F 2", ("C", "3"): "clefs.C 0", ("C", "4"): "clefs.C 2"}
SCRIPT = {
    "staccato": "staccato", "staccatissimo": "staccatissimo", "tenuto": "tenuto", "accent": "accent",
    "strong-accent": "marcato", "trill-mark": "trill", "turn": "turn", "mordent": "mordent", "inverted-mordent": "prall",
}
# Marks that change no pitch or rhythm, which the app's scores leave out.
LEFT_OUT = {"breath-mark", "caesura", "soft-accent", "other-articulation", "wavy-line", "up-bow", "down-bow", "fingering", "string"}
START, STOP = -1, 1
# A metronome mark, which the words around it may hold in part, as in "Moderato ( = 150)".
METRONOME = re.compile(r"\(?[^\w()]*(?:c\. ?)?\d[\d\s-]*\)?\s*$|\([^\w()]*\)|\s*\($")
PASSING = re.compile(r"\b(calando|ad lib|colla)", re.I)
SLOWER_STILL = re.compile(r"(?:rit|rall)\w*\.? (.*(?:langsamer|mosso))$", re.I)  # a passing change, then a lasting one
TEMPORARY = re.compile(r"[a-zà-ÿ]|(Poco |Un poco )?([Pp]iù|[Mm]eno)\b")
BACK = re.compile(r"(in |a )tempo\b|tempo\W*(\(|$)", re.I)
FIRST = re.compile(r"(1 ?[.º°o]*|primo) tempo|tempo (1|I\b|primo)|wie oben|come (prima|sopra)", re.I)
NUMERAL = re.compile(r"\W*([IVX]+)(?:\.|\s|$)")


def heading(words, before, speed=None):
    """The tempo that `words` set, or "" if they set none. `before` has the (heading, speed)
    of each earlier one, and `speed` is how fast the file plays this one: it tells which of
    them "a tempo" goes back to."""
    lasting = SLOWER_STILL.match(words)
    if lasting:
        return lasting[1]
    if any(p.search(words) for p in (PASSING, rules.RIT_WORDS, rules.ACCEL_WORDS, rules.CRESC_WORDS)):
        return ""
    if FIRST.search(words):
        return before[0][0] if before else ""
    if BACK.match(words):
        if speed and any(s for _, s in before):
            return min(reversed([x for x in before if x[1]]), key=lambda x: abs(x[1] - speed))[0]
        return next((h for h, _ in reversed(before) if not TEMPORARY.match(h)), "")
    words = re.split("[\ue000-\uf8ff]", words)[0]
    words = METRONOME.sub("", words).strip()
    if words.count("(") > words.count(")"):
        words = words[: words.rindex("(")].strip()
    return re.sub(r"^\(\s*(.*?)\s*\)$", r"\1", words).replace(" )", ")")


def bar_number(measure):
    """A measure's number, or None for one that has none of its own, such as the second half of a bar split by a repeat."""
    number = measure.get("number", "")
    return int(number) if number.isdigit() else None


class Reader:
    """The rows of one part. Its staves are numbered on from `first_staff`."""

    def __init__(self, first_staff):
        self.first_staff = first_staff
        self.graces = 0
        self.divisions, self.key, self.time, self.clefs, self.staves = 1, "0", None, {}, 1
        self.rows, self.tempos = [], []

    def ticks(self, element, tag="duration"):
        return Fraction(int(element.findtext(tag) or 0), self.divisions * 4)

    def staff(self, element):
        return str(self.first_staff + int(element.findtext("staff") or 1) - 1)

    def log(self, at, staff, voice, kind, *fields, grace=False):
        self.rows.append([at, "grace" if grace else "-", staff, voice, kind, *fields])

    def log_all(self, at, kind, value):
        for n in range(self.staves):
            self.log(at, str(self.first_staff + n), "0", kind, value)

    def begin(self, name):
        """Starts a movement, with the signatures already in force."""
        self.rows, self.tempos = [], []
        self.log_all(Fraction(0), "name", name)
        self.log_all(Fraction(0), "key", self.key)
        for n, clef in self.clefs.items():
            self.log(Fraction(0), str(self.first_staff + n), "0", "clef", clef)

    def attributes(self, element, at, name):
        self.divisions = int(element.findtext("divisions") or self.divisions)
        if element.find("staves") is not None:
            self.staves = int(element.findtext("staves"))
            self.log_all(at, "name", name)
        if element.find("key/fifths") is not None:
            self.key = element.findtext("key/fifths")
            self.log_all(at, "key", self.key)
        if element.find("time/beats") is not None:
            self.time = element.findtext("time/beats") + "/" + element.findtext("time/beat-type")
        for clef in element.findall("clef"):
            n = int(clef.get("number", 1)) - 1
            place = CLEF.get((clef.findtext("sign"), clef.findtext("line")), "clefs.other 0")
            self.clefs[n] = f"{place} {7 * int(clef.findtext('clef-octave-change') or 0)}"
            self.log(at, str(self.first_staff + n), "0", "clef", self.clefs[n])

    def direction(self, element, at):
        at += self.ticks(element, "offset")
        staff, voice = self.staff(element), element.findtext("voice")
        words = " ".join("".join(w.itertext()).strip() for w in element.iter("words")).strip()
        # Two headings set one under the other.
        headings = re.sub(r"(?<=[a-zà-ÿ])\s{1,2}(?=(Plus|Sehr)\b)", ". ", words)
        if element.find("sound[@tempo]") is not None or element.find(".//metronome") is not None:
            sound = element.find("sound[@tempo]")
            speed = float(sound.get("tempo")) if sound is not None else None
            tempo = heading(headings, self.tempos, speed)
            if tempo:
                self.tempos.append((tempo, speed))
                self.log(at, "0", "0", "tempo", tempo)
        elif words:
            self.log(at, staff, voice, "text", words)
        for mark in element.iter("dynamics"):
            for level in mark:
                self.log(at, staff, voice, "dynamic", level.text or level.tag if level.tag == "other-dynamics" else level.tag)
        for wedge in element.iter("wedge"):
            kind = "dim" if wedge.get("type") == "diminuendo" else "cresc"
            if wedge.get("type") != "continue":
                self.log(at, staff, voice, kind, STOP if wedge.get("type") == "stop" else START)

    def note(self, element, chord, at):
        """Logs one note or rest. `chord` is added whether a tie starts from the note."""
        staff, voice = self.staff(element), element.findtext("voice") or "1"
        grace = element.find("grace") is not None
        log = lambda kind, *fields: self.log(at, staff, voice, kind, *fields, grace=grace)
        hidden = element.get("print-object") == "no"
        for notations in element.findall("notations[@print-object='no']"):
            element.remove(notations)
        value = ""
        if element.findtext("type"):
            scale = Fraction(1)
            if element.find("time-modification") is not None:
                scale = Fraction(int(element.findtext("time-modification/normal-notes")), int(element.findtext("time-modification/actual-notes")))
            value = f"{LOG.get(element.findtext('type'), 9)} {len(element.findall('dot'))} {scale}"
        if element.find("rest") is not None:
            whole = element.find("rest").get("measure") == "yes" or not value
            log("bar-rest" if whole else "skip" if hidden else "rest", value)
            return
        pitch = element.find("pitch")
        head = element.findtext("notehead") or "normal"
        if pitch is None or element.find("cue") is not None:
            log("odd", "a cue or unpitched note")
            return
        if hidden and grace:
            return
        if hidden or head != "normal":
            log("odd", "hidden" if hidden else head)
        marks = []
        for kind in ("articulations", "ornaments", "technical"):
            for mark in element.findall(f"notations/{kind}/*"):
                if mark.tag in SCRIPT:
                    marks.append(SCRIPT[mark.tag])
                elif mark.tag == "tremolo":
                    log("tremolo", f"{mark.get('type', 'single')} {mark.text}")
                elif mark.tag not in LEFT_OUT:
                    log("odd", mark.tag)
        for tag in ("arpeggiate", "glissando", "slide", "non-arpeggiate"):
            if element.find(f"notations/{tag}") is not None:
                log("odd", tag)
        if element.find("notations/fermata") is not None:
            marks.append("fermata")
        step = "CDEFGAB".index(pitch.findtext("step"))
        tied = element.find("tie[@type='start']") is not None
        # Grace notes share one moment, so each chord of them is numbered.
        self.graces += grace and element.find("chord") is None
        log("note", f"{step} {float(pitch.findtext('alter') or 0) / 2} {int(pitch.findtext('octave')) - 4}", value, " ".join(marks), "tie" if tied else "", self.graces)
        for slur in element.findall("notations/slur"):
            if slur.get("type") in ("start", "stop"):
                log("slur", START if slur.get("type") == "start" else STOP)
        chord.append(tied)

    def end_chord(self, chord, element, at):
        """A tie is logged once for the chord, as LilyPond writes it."""
        if all(chord) and chord:
            self.log(at, self.staff(element), element.findtext("voice") or "1", "tie")

    def measure(self, element, start, name):
        """Logs a measure that starts at `start`, and gives its length."""
        now = longest = Fraction(0)
        begun, chord, head = Fraction(0), [], None
        for child in element:
            is_note = child.tag == "note"
            if head is not None and not (is_note and child.find("chord") is not None):
                self.end_chord(chord, head, start + begun)
                chord, head = [], None
            if child.tag == "attributes":
                self.attributes(child, start + now, name)
            elif child.tag == "direction":
                self.direction(child, start + now)
            elif child.tag == "backup":
                now -= self.ticks(child)
            elif child.tag == "forward":
                now += self.ticks(child)
            elif child.tag == "barline":
                repeat = child.find("repeat")
                if child.find("ending") is not None or repeat is not None:
                    self.log(start + (longest if child.get("location", "right") == "right" else 0), "0", "0", "volta")
            elif is_note:
                if child.find("chord") is None:
                    begun, head = now, child
                    if child.find("grace") is None:
                        now += self.ticks(child)
                self.note(child, chord, start + begun)
            longest = max(longest, now)
        if head is not None:
            self.end_chord(chord, head, start + begun)
        return longest


def movements(path):
    """A score_read.Movement for each movement, with `columns`, the (start, length) of its
    every measure, numbered or not."""
    root = ET.fromstring(build.score_xml(path))
    names = {p.get("id"): (p.findtext("part-name") or "").split("\n")[0] for p in root.iter("score-part")}
    parts = root.findall("part")
    readers, first = [], 1
    for part in parts:
        readers.append(Reader(first))
        readers[-1].log(Fraction(0), str(first), "0", "name", names[part.get("id")])
        first += max([int(s.text) for s in part.iter("staves")] or [1])
    out, bars, columns, at, last, numeral = [], [], [], Fraction(0), None, None

    def close():
        if bars:
            rows = bars + [row for reader in readers for row in reader.rows]
            out.append(score_read.Movement(rows))
            out[-1].numeral = numeral
            out[-1].columns = columns

    for column in zip(*(part.findall("measure") for part in parts)):
        number = bar_number(column[0])
        if number in (0, 1) and last is not None and number < last:
            close()
            bars, columns, at, last, numeral = [], [], Fraction(0), None, None
            for reader, part in zip(readers, parts):
                reader.begin(names[part.get("id")])
        if number in (0, 1):
            printed = [NUMERAL.match(w.text or "") for w in column[0].iter("words")]
            # The last, as one left unfinished may be named before it.
            numeral = next((m[1] for m in reversed(printed) if m), numeral)
        lengths = [reader.measure(m, at, names[part.get("id")]) for reader, m, part in zip(readers, column, parts)]
        length = max(lengths)
        columns.append((at, length))
        if number is not None:
            bars.append([at, "-", "0", "0", "bar", number, 0, readers[0].time or "", length])
            last = number
        at += length
    close()
    return [m for m in out if m.staves]
