# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""Rules that turn score markings and analyses into excerpt facts, and the
licence and period tables the excerpt builder filters by."""

import re

from music21 import pitch

# --- Licence -----------------------------------------------------------------

# A work is used when its composer died in 1955 or earlier (public domain in
# the UK, life + 70) and it was published before 1931 (public domain in the
# US). A composer who died before 1931 published every work in time unless it
# appeared posthumously; later composers need a work listed here with its
# first publication.
LATE_COMPOSER_WORKS = {
    ("Ravel,_Maurice", "String Quartet in F major"): "first published 1904 (Durand)",
    ("Berg,_Alban", "frühe Lieder"): "first published 1928 (Universal Edition)",
    (
        "Webern,_Anton",
        "Lieder aus “Der siebente Ring”, Op.3",
    ): "first published 1919 (Verein für musikalische Privataufführungen)",
    (
        "Webern,_Anton",
        "Lieder nach Gedichten von Stefan George, Op.4",
    ): "first published 1923 (Universal Edition)",
    (
        "Ives,_Charles",
        "Songs",
    ): "first published 1922, in 114 Songs (privately printed)",
    ("Elgar,_Edward", "Songs, Op.60"): "first published 1910 (Novello)",
    ("Elgar,_Edward", "Lieder"): "first published 1907 (Ascherberg), as Seven Lieder",
    ("Elgar,_Edward", "Is She Not Passing Fair"): "first published 1908 (Boosey)",
    (
        "Delius,_Frederick",
        "Songs, RT V16",
    ): "first published 1896 (Grus, and the journal L'Aube)",
    (
        "Delius,_Frederick",
        "Old English Lyrics",
    ): "first published 1919 (Winthrop Rogers)",
    (
        "Bartók,_Béla",
        "String Quartet No.1, Op.7 (Sz.40)",
    ): "first published 1911 (Rózsavölgyi)",
    (
        "Bartók,_Béla",
        "String Quartet No.2, Op.17 (Sz.67)",
    ): "first published 1920 (Universal Edition)",
}


# Works that appeared after their composer's death, and too late.
POSTHUMOUS = {
    (
        "Janáček,_Leoš",
        "String Quartet No.2 “Intimate Letters”",
    ),  # 1938 (Hudební matice)
}


def public_domain(died, composer_path, work=None):
    if died > 1955 or (composer_path, work) in POSTHUMOUS:
        return False
    if died <= 1930:
        return True
    return work is not None and (composer_path, work) in LATE_COMPOSER_WORKS


# When in Rome quartet analyses usable with the OpenScore scores, by When in
# Rome composer folder and opus: the OpenScore composer folder.
# Each needs its own licence; the Op. 20 analyses are Apache-2.0.
QUARTET_ANALYSES = {
    ("Haydn,_Franz_Joseph", "Op20"): "Haydn,_Joseph",
}


def analyst_of(romantext):
    """Who a RomanText analysis's `Analyst:` header credits, without how they
    worked, or None where it names nobody."""
    m = re.search(r"^Analyst:[ \t]*(\S.*)$", romantext, flags=re.MULTILINE)
    if not m:
        return None
    credited = m.group(1)
    name = re.split(r",? manually\b| via the | and his computer|[ ,-]*https?:", credited)[0].strip()
    if "with colleagues and students" in credited:
        name += " with colleagues and students"
    return name.replace("Anonymous", "an anonymous")


def publication_note(composer_path, work):
    note = LATE_COMPOSER_WORKS.get((composer_path, work))
    return f"; {note}" if note else ""


# --- Voices and ids ---------------------------------------------------------


def roles(count):
    """Voice role of each of `count` staves or parts, top to bottom: the first
    is the melody, the lowest the bass, everything else inner."""
    return [
        "melody" if i == 0 else "bass" if i == count - 1 else "inner"
        for i in range(count)
    ]


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


# --- Period ------------------------------------------------------------------

# Composers whose music sits squarely in one period. Composers who straddle two
# (Beethoven, Schubert) are left out so a period answer is never arguable.
PERIOD = {
    "Buxtehude,_Dieterich": "Baroque",
    "Corelli,_Arcangelo": "Baroque",
    "Pachelbel,_Johann": "Baroque",
    "Purcell,_Henry": "Baroque",
    "Couperin,_François": "Baroque",
    "Vivaldi,_Antonio": "Baroque",
    "Telemann,_Georg_Philipp": "Baroque",
    "Rameau,_Jean-Philippe": "Baroque",
    "Bach,_Johann_Sebastian": "Baroque",
    "Handel,_George_Frideric": "Baroque",
    "Scarlatti,_Domenico": "Baroque",
    "Haydn,_Joseph": "Classical",
    "Mozart,_Wolfgang_Amadeus": "Classical",
    "Boccherini,_Luigi": "Classical",
    "Ditters_von_Dittersdorf,_Carl": "Classical",
    "Saint-Georges,_Joseph_Bologne": "Classical",
    "Mendelssohn,_Felix": "Romantic",
    "Hensel,_Fanny": "Romantic",
    "Chopin,_Frédéric": "Romantic",
    "Schumann,_Robert": "Romantic",
    "Schumann,_Clara": "Romantic",
    "Brahms,_Johannes": "Romantic",
    "Tchaikovsky,_Pyotr": "Romantic",
    "Dvořák,_Antonín": "Romantic",
    "Grieg,_Edvard": "Romantic",
    "Smetana,_Bedřich": "Romantic",
    "Borodin,_Alexander": "Romantic",
    "Franck,_César": "Romantic",
    "Verdi,_Giuseppe": "Romantic",
    "Ravel,_Maurice": "Twentieth century",
    "Bartók,_Béla": "Twentieth century",
    "Janáček,_Leoš": "Twentieth century",
    "Boulanger,_Lili": "Twentieth century",
}

PERIOD_EVIDENCE = {
    "Baroque": "a steady, unbroken rhythmic drive, lines that imitate one another, and a bass that keeps moving",
    "Classical": "clear, balanced phrases that answer each other, a tune over a simple accompaniment, and plain cadences",
    "Romantic": "a long, singing melody, rich chromatic harmony and wide swings of tempo and dynamics",
    "Twentieth century": "harmony that blurs or sidesteps traditional chords, unusual scales, and irregular or shifting rhythms",
}


# Works whose composer's output spans two periods, labelled where both the
# date and the style leave no doubt.
PERIOD_OF_WORK = {
    ("Debussy,_Claude", "Chansons de France"): "Twentieth century",  # 1904
    ("Satie,_Erik", "Socrate"): "Twentieth century",  # 1917-18
    ("Satie,_Erik", "Petites mélodies"): "Twentieth century",  # 1920
    ("Satie,_Erik", "Ludions"): "Twentieth century",  # 1923
    ("Webern,_Anton", "Lieder aus “Der siebente Ring”, Op.3"): "Twentieth century",
    (
        "Webern,_Anton",
        "Lieder nach Gedichten von Stefan George, Op.4",
    ): "Twentieth century",
}


def period_of(composer_path, work=None):
    period = PERIOD_OF_WORK.get((composer_path, work)) or next(
        (p for prefix, p in PERIOD.items() if composer_path.startswith(prefix)), None
    )
    return period and {"name": period, "evidence": PERIOD_EVIDENCE[period]}


# --- Dynamics, tempo and character -------------------------------------------

LEVELS = {"ppp": "p", "pp": "p", "p": "p", "f": "f", "ff": "f", "fff": "f"}
MID_LEVELS = {"mp", "mf"}
LOUDNESS = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"]
# Accents mark one note, not the level the music goes on at.
ACCENTS = {"sf", "sfz", "sffz", "fz", "rf", "rfz"}
CRESC_WORDS = re.compile(r"\b(cresc|decresc|dim)", re.IGNORECASE)
RIT_WORDS = re.compile(
    r"\b(rit|ritard|ritardando|riten|ritenuto|rall|rallentando|allarg|allargando)\b",
    re.IGNORECASE,
)
ACCEL_WORDS = re.compile(r"\b(accel|accelerando|string|stringendo)\b", re.IGNORECASE)


def written_once(marks, beat):
    """The excerpt's dynamics as heard: (starting level, later marks,
    changes). A mark the same as one within the beat before it is the same
    mark on another staff, and a level mark the same as the level in force
    restates it, so neither counts. Crescendos (or diminuendos) starting
    within a beat of each other are one change, from the first start to the
    last end. Where the excerpt opens on an accent, the level is the one in
    force before it. The starting level is None when the marks at the start
    disagree or name no level."""
    kept = []
    for a, v in marks["dynamics"]:
        if not any(v == w and a - b <= beat for b, w in kept):
            kept.append((a, v))
    opening = {v for a, v in kept if a <= 0} - ACCENTS
    level = (
        marks["before"] if not opening else opening.pop() if len(opening) == 1 else None
    )
    later, current = [], level
    for a, v in kept:
        if a > 0 and v != current:
            later.append((a, v))
            if v not in ACCENTS:
                current = v
    changes = sorted(
        [tuple(h) for h in marks["hairpins"]]
        + [
            (a, None, "cresc" if re.search(r"\bcresc", t, re.IGNORECASE) else "dim")
            for a, t in marks["texts"]
            if CRESC_WORDS.search(t)
        ],
        key=lambda c: c[0],
    )
    merged = []
    for a, b, kind in changes:
        same = next((m for m in merged if m[2] == kind and a - m[0] <= beat), None)
        if same:
            same[1] = None if None in (same[1], b) else max(same[1], b)
        else:
            merged.append([a, b, kind])
    return level, later, [tuple(m) for m in merged]


def dynamics_fact(marks, length, beat):
    """A loudness fact for an excerpt (marks read as written_once gives
    them): a steady p or f with nothing changing it; one crescendo or
    diminuendo from a marked level, with any later level mark in its
    direction; or a sudden change, one new level mark of the other kind (p
    to f or f to p, subito or not) with nothing gradual leading to it, far
    enough in to hear both sides."""
    level, later, changes = written_once(marks, beat)
    if level not in LEVELS:
        return None
    if not later and not changes:
        return {"level": LEVELS[level]}
    if not changes and len(later) == 1:
        a, to = later[0]
        if (
            to in LEVELS
            and LEVELS[to] != LEVELS[level]
            and length / 4 <= a <= length * 3 / 4
        ):
            return {
                "level": LEVELS[level],
                "change": "sudden",
                "to": LEVELS[to],
                "from": round(a / length, 3),
            }
        return None
    if len(changes) != 1:
        return None
    a, b, kind = changes[0]
    b = length if b is None else b
    if (b - a) < length / 3 or a > length * 0.6:
        return None
    step = 1 if kind == "cresc" else -1
    current = LOUDNESS.index(level)
    for _, v in later:
        if v not in LOUDNESS or (LOUDNESS.index(v) - current) * step <= 0:
            return None
        current = LOUDNESS.index(v)
    return {"level": LEVELS[level], "change": kind, "from": round(a / length, 3)}


# Words a direction after a rit. or accel. may be made of without touching
# the tempo: dynamics, bowing, mutes, expression and the words joining them.
PLAYING_WORDS = re.compile(
    r"(?:(?:cresc|decresc|dim|arco|pizz|espr|dolce|marc(?!ia)|legato|stacc|ten|sord|div|unis)\w*"
    r"|p+|f+|mf|mp|sfz?|fz|poco|molto|sempre|più|piu|un|ben|assai|subito|ma|a|e|ed"
    r"|und|et|con|senza|sul|il)\.?",
    re.IGNORECASE,
)


def playing_direction(text):
    return all(PLAYING_WORDS.fullmatch(w) for w in re.findall(r"[^\s,;:()]+", text))


def tempo_change_fact(marks, length):
    """A ritardando or accelerando marked inside the excerpt, at least a
    quarter of the way in. A mark of the same kind may repeat it (on another
    staff, say), but every other text from there on must be a playing
    direction, so nothing returns to tempo or names a new one."""
    kind = lambda t: (
        "rit" if RIT_WORDS.search(t) else "accel" if ACCEL_WORDS.search(t) else None
    )
    marked = [(a, t) for a, t in marks["texts"] if kind(t)]
    if not marked or len({kind(t) for _, t in marked}) > 1:
        return None
    a, marking = marked[0]
    if any(
        at >= a and not kind(t) and not playing_direction(t) for at, t in marks["texts"]
    ):
        return None
    if not (length * 0.25 <= a <= length * 0.75):
        return None
    return {
        "change": kind(marking),
        "from": round(a / length, 3),
        "marking": direction(marking) or marking,
    }


# Headings that name a character, with what the word means.
CHARACTER_WORDS = [
    (
        "march-like",
        re.compile(
            r"\b(alla marcia|tempo di marcia|marcia|marziale|marche|in march time|marschm[aä]ssig|im marschtempo)\b",
            re.IGNORECASE,
        ),
        "in the manner of a march",
    ),
    (
        "playful",
        re.compile(
            r"\b(scherzando|giocoso|scherzoso|capriccioso|burlesco|neckisch|schalkhaft|mit humor)\b",
            re.IGNORECASE,
        ),
        "playful, joking",
    ),
    (
        "songful",
        re.compile(r"\b(cantabile|cantando|gesangvoll|singend)\b", re.IGNORECASE),
        "in a singing style",
    ),
    (
        "solemn",
        re.compile(
            r"\b(grave|gravement|solenne|solennel|religioso|feierlich|mesto|lugubre|funebre)\b",
            re.IGNORECASE,
        ),
        "solemn, grave",
    ),
]


def character_fact(text):
    if not text:
        return None
    for word, pattern, meaning in CHARACTER_WORDS:
        m = pattern.search(text)
        if m:
            return {
                "word": word,
                "marking": text,
                "keyword": m.group(1),
                "meaning": meaning,
            }
    return None


TEMPO_WORDS = [
    (r"\bprestissimo\b", 192),
    (r"\bpresto\b", 176),
    (r"\bvivacissimo\b", 168),
    (r"\bvivace\b", 152),
    (r"\ballegro (?:molto )?moderato\b", 116),
    (r"\ballegro molto\b|\bmolto allegro\b", 144),
    (r"\ballegro\b", 132),
    (r"\ballegretto\b", 112),
    (r"\bmoderato\b", 104),
    (r"\bandantino\b", 92),
    (r"\bandante\b", 84),
    (r"\badagio\b", 66),
    (r"\blarghetto\b", 60),
    (r"\blento\b", 54),
    (r"\blargo\b", 50),
    (r"\bgrave\b", 44),
    (r"\bsehr schnell\b", 160),
    (r"\bschnell\b", 144),
    (r"\blebhaft\b", 132),
    (r"\bbewegt\b", 112),
    (r"\bm[aä]ss?ig\b|\bmäßig\b", 88),
    (r"\bsehr langsam\b", 48),
    (r"\blangsam\b", 60),
    (r"\bruhig\b", 66),
    (r"\bvite\b", 144),
    (r"\banim[ée]\b", 126),
    (r"\bmod[ée]r[ée]\b", 100),
    (r"\blent\b", 56),
    (r"\bcon moto\b", 108),
    (r"\bmesto\b", 60),
    (r"\bslow march\b", 72),
    (r"\bnot (?:too )?fast\b", 80),
]


# Words that change the tempo there is, or go back to an earlier one, and set none.
RELATIVE = re.compile(
    r"\b(pi[uù]|meno|plus|moins|a tempo|tempo (i|1|primo)|(1o|primo) tempo)\b",
    re.IGNORECASE,
)


FIRST_TEMPO = re.compile(r"\b(tempo (i|1|primo)|(1o|primo) tempo)\b", re.IGNORECASE)


def names_tempo(text):
    return not RELATIVE.search(text) and any(
        re.search(p, text, re.IGNORECASE) for p, _ in TEMPO_WORDS
    )


def unnumbered(text):
    """A movement's heading without its number, as in "III - Presto" or "Duet 1 - Allegro",
    if a tempo or character is left."""
    words = re.sub(r"^(.*\d|[IVX]+)\W+(?=[^\W\d])", "", text)
    return words if names_tempo(words) or character_fact(words) else text


HANDS = re.compile(r"[mlr]\. ?[dsgh]\.$", re.I)
# A metronome mark, which the words around it may hold in part, as in "Moderato ( = 150)".
METRONOME = re.compile(
    r"\(?[^\w()]*(?:c\. ?|ca\. ?)?\d[\d\s-]*\)?\s*$|\([^\w()]*\)|\s*\($"
)
SYLLABLES = {
    "cre",
    "scen",
    "tar",
    "dan",
    "min",
    "uen",
}  # of a word spread under the notes, as in cre - scen - do
LONGEST_WORDS = 40
MOST_AT_ONCE = 3  # more are the verses of a song


def direction(text):
    """The words of a tempo or playing direction without its metronome mark, or "" for the other
    words of an edition: rehearsal numbers, sung syllables and editors' notes."""
    words = METRONOME.sub(
        "", " ".join(re.sub("[\ue000-\uf8ff]", "", text or "").split())
    ).strip()
    if words.startswith("(") and words.endswith(")"):
        words = words[1:-1].strip()
    if (
        not (re.search(r"[^\W\d_]{3}", words) or HANDS.match(words))
        or words.lower() in SYLLABLES
    ):
        return ""
    if (
        len(words) > LONGEST_WORDS
        or re.search(r"^\*|\d", words)
        or words.count("(") != words.count(")")
    ):
        return ""
    return words


def directions(texts, bar):
    """The directions among (position, text) pairs. An edition prints one over each stave that
    follows it, so one is given once in the time of a bar. Singers' names are in capitals."""
    found = []
    for at, text in texts:
        words = direction(text)
        if (
            words
            and not words.isupper()
            and not any(w == words and at - a < bar for a, w in found)
        ):
            found.append([at, words])
    return [
        [at, w] for at, w in found if sum(a == at for a, _ in found) <= MOST_AT_ONCE
    ]


def first_tempo_returns(texts):
    """Where the music goes back to its first tempo, as (position, whether it is clear
    which that is). After a slow introduction, Tempo I may mean the introduction's or
    the main section's."""
    named = [(a, t) for a, t in texts if names_tempo(t)]
    return [
        (a, len({t for b, t in named if b < a}) == 1)
        for a, t in texts
        if FIRST_TEMPO.search(t) and not names_tempo(t) and any(b < a for b, _ in named)
    ]


def unclear_tempo(bpm, texts):
    """(position, whether the tempo from there is unclear)."""
    known = {a for a, _ in bpm} | {a for a, t in texts if names_tempo(t)}
    return sorted(
        [(a, False) for a in known]
        + [(a, not clear) for a, clear in first_tempo_returns(texts) if a not in known]
    )


def tempo_headings(texts, headings):
    """The texts that set the tempo or character from where they stand: any
    text naming a tempo, or going back to the first, and a heading (a tempo mark, the
    movement's title, or a text with a capital letter at the start of a bar of the
    melody) naming a character. A character word elsewhere, such as
    cantabile over a phrase, describes only what it stands over."""
    named = sorted((a, t) for a, t in texts if names_tempo(t))
    return sorted(
        named
        + [(a, t) for a, t in headings if character_fact(t) and not names_tempo(t)]
        + [(a, named[0][1] if clear else "") for a, clear in first_tempo_returns(texts)]
    )


def speeds(bpm, texts):
    """The metronome marks, (position, crotchets a minute), with None where a later text
    sets a tempo of its own, and the first again where one goes back to it."""
    opens = min((a for a, t in texts if names_tempo(t)), default=0)
    first = next((b for a, b in bpm if a <= opens), None)
    marked = {a for a, _ in bpm}
    return sorted(
        bpm
        + [(a, None) for a, t in texts if names_tempo(t) and a not in marked]
        + [
            (a, first)
            for a, clear in first_tempo_returns(texts)
            if clear and a not in marked
        ],
        key=lambda mark: mark[0],
    )


def tempo_of(text, bpm):
    """The excerpt's tempo: its metronome mark if it has one, otherwise a
    conventional speed for its tempo word, otherwise a moderate 96."""
    if bpm:
        return {"marking": text or "", "bpm": round(bpm)}
    if text:
        for pattern, value in TEMPO_WORDS:
            if re.search(pattern, text, re.IGNORECASE):
                return {"marking": text, "bpm": value}
    return {"marking": text or "", "bpm": 96}


# --- Cadences and modulation ---------------------------------------------------


def cadence_type(a, b):
    """The cadence a chord pair (from a Roman-numeral analysis) makes, or None.
    Both chords are in one key; b arrives on a downbeat in root position."""
    an, bn = a["numeral"], b["numeral"]
    if an.upper() == "V" and a["inversion"] == 0 and bn.upper() == "I":
        return "perfect"
    if an.upper() == "V" and a["inversion"] == 0 and bn.upper() == "VI":
        return "interrupted"
    if an.upper() == "IV" and a["inversion"] == 0 and bn.upper() == "I":
        return "plagal"
    if bn == "V" and not b["seventh"] and an.upper() in ("I", "II", "IV", "VI"):
        return "imperfect"
    return None


def relation(k1, m1, k2, m2):
    """How key 2 relates to key 1, for the modulations the tests use."""
    d = (
        pitch.Pitch(k2.replace("b", "-")).pitchClass
        - pitch.Pitch(k1.replace("b", "-")).pitchClass
    ) % 12
    if m1 == "major":
        if m2 == "major" and d == 7:
            return "dominant"
        if m2 == "major" and d == 5:
            return "subdominant"
        if m2 == "minor" and d == 9:
            return "relative minor"
    else:
        if m2 == "major" and d == 3:
            return "relative major"
        if d == 7:  # the dominant major or minor; the exam asks only for "dominant"
            return "dominant"
        if m2 == "minor" and d == 5:
            return "subdominant"
    return None


# --- Articulation ----------------------------------------------------------------

# One mark per melody onset: (slurred, staccato) -> character.
ARTICULATION_MARKS = {
    (False, False): "-",
    (True, False): "~",
    (False, True): ".",
    (True, True): "+",
}


def articulation_of(marks):
    """Legato when nearly every onset is slurred and none staccato;
    staccato when most are staccato and hardly any slurred."""
    share = lambda *cs: sum(marks.count(c) for c in cs) / len(marks)
    slur, stacc = share("~", "+"), share(".", "+")
    if stacc >= 0.7 and slur <= 0.1:
        return "staccato"
    if slur >= 0.85 and stacc == 0:
        return "legato"
    return None


# --- Clap-back -----------------------------------------------------------------

CLAP_VALUES = {0.5, 1.0, 1.5, 2.0}


def _rhythm_variants(bar):
    """The one-step changes to a bar's rhythm that make the wrong answers of a
    clap-back question (rhythm.js rhythmVariants)."""
    out = []
    for i in range(len(bar) - 1):
        if bar[i] != bar[i + 1]:
            out.append(bar[:i] + [bar[i + 1], bar[i]] + bar[i + 2 :])
        if bar[i] == 0.5 and bar[i + 1] == 0.5:
            out.append(bar[:i] + [1.0] + bar[i + 2 :])
    for i, d in enumerate(bar):
        if d == 1.0:
            out.append(bar[:i] + [0.5, 0.5] + bar[i + 1 :])
    return out


def clappable(clap):
    """Whether a clap fact can make a question: every note value nameable and
    at least two wrong answers to offer (rhythm.js clappable)."""
    bars = clap["bars"]
    return all(d in CLAP_VALUES for bar in bars for d in bar) and (
        sum(len(_rhythm_variants(list(bar))) for bar in bars) >= 2
    )


# --- Features an excerpt answers surely ----------------------------------------

# The features the app asks about one excerpt at a time, and the test each
# fact must pass to answer it beyond doubt (features.js EXCERPT_HAS).
SURE = {
    "dynamics": lambda f: (
        "dynamics" in f
        and (
            f["dynamics"].get("change") in ("cresc", "dim", "sudden")
            or (
                f["dynamics"].get("level") in ("p", "f")
                and not f["dynamics"].get("change")
            )
        )
    ),
    "articulation": lambda f: f.get("articulation") in ("legato", "staccato"),
    "tempoChange": lambda f: "tempoChange" in f,
    "character": lambda f: "character" in f,
    "period": lambda f: "period" in f,
    "texture": lambda f: f.get("texture") in ("single", "accompanied", "twoLines"),
    "tonality": lambda f: "key" in f,
    "structure": lambda f: "structure" in f,
}


def sure_features(ex):
    return [use for use, test in SURE.items() if test(ex["facts"])]


# --- How many excerpts to keep for each use ----------------------------------------

QUOTAS = {
    "metre": 73,
    "dynamics": 60,
    "articulation": 48,
    "tempoChange": 24,
    "character": 36,
    "texture": 36,
    "clap": 73,
    "period": 73,
    "tonality": 73,
    "structure": 60,
}
ANALYSED_QUOTAS = {"cadence": 145, "modulation": 60, "tonality": 73}

# Whole test pieces, taken before the per-use quotas. From Grade 1 the exam
# asks about two features of one piece, and from Grade 4 the candidate then
# claps back an extract of it (exam.js featurePiece). For each pair of
# features, up to PAIR_PIECES scores with an excerpt in simple time that
# answers both, and a clap-back extract from the same score.
TEST_METRES = {"2/4", "3/4", "4/4"}
PAIR_FEATURES = [
    "dynamics",
    "articulation",
    "tempoChange",
    "character",
    "period",
    "texture",
    "tonality",
    "structure",
]
PAIR_PIECES = 12

# Excerpts answering at least RICH_FEATURES features surely, for the Grade 8
# test that asks the candidate to describe a piece's features.
RICH = 48
RICH_FEATURES = 4

PER_PIECE = 2

# How many pieces must give each answer to a pair of features before the app asks it of
# real music (stimulus.js MIN_PER_ANSWER), and how many to take by a composer who is new.
ANSWER_PIECES = 3
COMPOSER_PIECES = 4
# Pieces in each period, so that the daily mystery piece (mystery.js) goes months without
# repeating and none is rare in the Grade 8 description.
PERIOD_PIECES = 32


# --- Key from the notes ------------------------------------------------------------

MAJOR_STEPS = (0, 2, 4, 5, 7, 9, 11)
MINOR_STEPS = (0, 2, 3, 5, 7, 8, 9, 10, 11)  # natural, harmonic and melodic
TONICISING = {"major": {6, 8}, "minor": {6}}
# Keys round the circle of fifths: a signature of n sharps (negative for
# flats) names major key n + 7 and minor key n + 10.
FIFTHS = [
    "Cb",
    "Gb",
    "Db",
    "Ab",
    "Eb",
    "Bb",
    "F",
    "C",
    "G",
    "D",
    "A",
    "E",
    "B",
    "F#",
    "C#",
    "G#",
    "D#",
    "A#",
]


def key_named(sharps, mode):
    return FIFTHS[sharps + (7 if mode == "major" else 10)]


def pc_of(name):
    return pitch.Pitch(name.replace("b", "-")).pitchClass


def _sounding(cut, start, end):
    return [n for n in cut if n[0] < end and n[0] + n[1] > start]


def chord_fit(cut, start, end, pcs):
    """The share of the sounding time from start to end spent on `pcs`."""
    inside = _sounding(cut, start, end)
    overlap = lambda n: min(n[0] + n[1], end) - max(n[0], start)
    total = sum(overlap(n) for n in inside)
    return sum(overlap(n) for n in inside if n[2] % 12 in pcs) / total if total else 0


def _lowest(cut, at):
    sounding = _sounding(cut, at, at + 1)
    return min(sounding, key=lambda n: n[2]) if sounding else None


def key_fact(cut, bar, beat, sharps):
    """The excerpt's key, when its notes close with a perfect cadence in the
    key its signature names: the final bar opens on a root-position tonic
    triad with its mode's third and not the other one, the bass before it is
    the dominant under a dominant chord with its leading note, the music
    starts on the tonic or dominant chord, and nearly every note is in the
    key's scale. No note may point to a neighbouring key (TONICISING): a
    passage heading for the dominant or, in major, cadencing in a minor
    key's relative major sounds the key's raised 4th or raised 5th. `cut` is
    [onset, length, midi, voice] in ticks."""
    if sharps is None or not -7 <= sharps <= 7:
        return None
    end = max(n[0] + n[1] for n in cut)
    arrival = (end - 1) // bar * bar
    low = _lowest(cut, arrival)
    if not low or low[0] != arrival:
        return None
    tonic = low[2] % 12
    heard = {n[2] % 12 for n in _sounding(cut, arrival, min(arrival + beat, end))}
    major, minor = (tonic + 4) % 12, (tonic + 3) % 12
    if major in heard and minor not in heard:
        mode, third = "major", major
    elif minor in heard and major not in heard:
        mode, third = "minor", minor
    else:
        return None
    name = key_named(sharps, mode)
    if pc_of(name) != tonic:
        return None
    dominant, leading = (tonic + 7) % 12, (tonic + 11) % 12
    tonic_chord = {tonic, third, dominant}
    dominant_chord = {dominant, leading, (tonic + 2) % 12, (tonic + 5) % 12}
    final = (arrival, min(arrival + beat, end))
    if chord_fit(cut, *final, tonic_chord) < 0.75:
        return None
    before = _lowest(cut, arrival - 1)
    if not before or before[2] % 12 != dominant:
        return None
    approach = (max(before[0], arrival - bar), arrival)
    if _lowest(cut, approach[0])[2] % 12 != dominant:
        return None
    if chord_fit(cut, *approach, dominant_chord) < 0.75 or leading not in {
        n[2] % 12 for n in _sounding(cut, *approach)
    }:
        return None
    scale = {
        (tonic + s) % 12 for s in (MAJOR_STEPS if mode == "major" else MINOR_STEPS)
    }
    if chord_fit(cut, 0, end, scale) < 0.9:
        return None
    if any((n[2] - tonic) % 12 in TONICISING[mode] for n in cut):
        return None
    if (
        max(
            chord_fit(cut, 0, beat, tonic_chord),
            chord_fit(cut, 0, beat, dominant_chord),
        )
        < 0.75
    ):
        return None
    span = lambda at, stop, pcs, bass: {
        "at": at,
        "length": stop - at,
        "pcs": sorted(pcs),
        "bass": bass,
    }
    return {
        "key": name,
        "mode": mode,
        "chords": [
            span(*approach, dominant_chord, dominant),
            span(*final, tonic_chord, tonic),
        ],
    }


# --- Structure -----------------------------------------------------------------------

# The forms looked for, with each one's section length in bars: 16 bars at most.
FORM_SECTIONS = [("AABA", 4), ("ABA", 4), ("AB", 4), ("AB", 8)]
SAME = 0.75  # share of the melody's notes two statements of A share
DIFFERENT = 0.3  # most a B may share with A at any transposition
MAX_STRUCTURE_SECONDS = 50


def melody_line(cut, start, end):
    """The melody's (onset from start, midi) pairs between start and end,
    the highest note at each onset."""
    top = {}
    for at, _, midi, voice in cut:
        if voice == 0 and start <= at < end and midi > top.get(at, -1):
            top[at] = midi
    return {(at - start, midi) for at, midi in top.items()}


def likeness(a, b, shift=0):
    if not a or not b:
        return 0
    return len(a & {(at, midi + shift) for at, midi in b}) / max(len(a), len(b))


def unlike(a, b):
    return max(likeness(a, b, s) for s in range(-12, 13)) <= DIFFERENT


def form_holds(lines, bar, section_bars, form):
    """Whether melody lines (melody_line), one per section of `section_bars`
    bars, make `form`: every A the same tune, every B unlike every A at any
    transposition, and a melody sounding through each section."""
    for line in lines:
        bars_sung = {at // bar for at, _ in line}
        if len(bars_sung) < section_bars - 1 or len(line) < 2 * section_bars:
            return False
    a = [line for line, s in zip(lines, form) if s == "A"]
    b = [line for line, s in zip(lines, form) if s == "B"]
    return all(likeness(a[0], x) >= SAME for x in a[1:]) and all(
        unlike(x, y) for x in b for y in a
    )


def form_of(cut, bar, section_bars, form):
    """Whether the cut, sections of `section_bars` bars laid end to end, has
    `form` (form_holds)."""
    length = section_bars * bar
    lines = [melody_line(cut, i * length, (i + 1) * length) for i in range(len(form))]
    return form_holds(lines, bar, section_bars, form)
