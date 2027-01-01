# Fact-check pass

A two-layer accuracy check over the curriculum's verifiable claims.

- **Layer 1 - numeric (automated, durable):** `test/facts.test.js` re-derives every
  number shown in the Reference tab from first principles and fails CI on any
  drift.
- **Layer 2 - prose (one-time, web-verified):** every historical, etymological
  and definitional claim in `src/content/` and `src/ui/explainers/` was
  checked against authoritative sources. Clear errors and the well-supported
  tightenings were fixed; the remaining judgement calls are listed at the end.

---

## Issue 75 - science and history audit

The music labs add a third, visible accuracy layer. Every lab separates these, in the box
under "How it works", which starts open. The first is set out only where the figures shown don't speak for themselves:

- **Measured or calculated:** controlled settings and deterministic model output.
- **Inferred:** a perceptual or real-instrument conclusion drawn from the model.
- **Musical convention:** a learned name, tuning target, notation system or
  stylistic interpretation that the physical result cannot choose.

This separation is important. Acoustics can model interference, spectra and
string motion. It cannot, by itself, explain culturally learned harmony,
metrical categories or emotional meaning.

| Lab or revised explainer | Verified claim | Scope correction |
|---|---|---|
| Frequency, ratios and cents | Interval size in cents is `1200 log2(f2/f1)`; equal ratios map to equal logarithmic distances. | Frequency is the main correlate of pitch, not the complete percept. Detection does not have one universal 5-cent threshold. |
| Beating | Two nearby sine waves produce amplitude beats at `abs(f2-f1)`. | Beating and roughness are contributors to sensory consonance, not a derivation of harmony or preference. |
| Harmonic spectrum | Harmonic components occur at integer multiples in the ideal periodic model; a missing-fundamental pitch can remain when F0 energy is absent. | Spectral and temporal pitch cues both matter. Timbre also depends on onset, decay and other time-varying structure. |
| Strings of a piano note | "All but the lowest notes of a piano have multiple strings tuned to the same frequency": [Piano acoustics](https://en.wikipedia.org/wiki/Piano_acoustics). Tuners tune them "to the same frequency to eliminate beats": [Piano tuning](https://en.wikipedia.org/wiki/Piano_tuning). | The lab plays two steady synthesised notes, not real strings, which also fade. |
| Stretched string | For an ideal flexible string, `f1 = sqrt(T/mu)/(2L)`. | Real strings have stiffness, end effects and body coupling. Note names require a tuning convention. |
| Following one line (issue 24) | Notes close in pitch tend to join into one stream; interleaved tunes were recognised better as their ranges moved apart, most of all once the overlap was gone (Dowling 1973). A loudness difference alone lets a listener focus on either stream. Positively correlated pitch motion encourages concurrent tones to fuse. | The loudness and interleaving results used notes heard in turn, so the lab calls them a guide to simultaneous lines, not a full account. |
| String weight | A piano's bass strings have "a steel core wrapped with one or two layers of copper wire": [Piano](https://en.wikipedia.org/wiki/Piano). | |
| Clarinet's low notes | Odd harmonics predominate in the lowest register: [UNSW, Clarinet acoustics](https://newt.phys.unsw.edu.au/jw/clarinetacoustics.html). | The lab's sound with harmonics 1, 3 and 5 is only "a little like" one. |
| Pure and tempered 3rds | On C3, the fifth partial of C and the fourth of a tempered E are 5.2 Hz apart, so they beat about five times a second. The tempered 3rd is 13.7 cents wider than 5:4. | Heard with a synthesised note of six partials. |
| Monochord history | Ancient Greek harmonic science used the monochord; Mersenne experimentally connected string vibration to length and tension in the seventeenth century. | The familiar Pythagoras discovery story is later tradition, not a contemporary eyewitness report. |

### Sources used for issue 75

- Frequency and logarithmic pitch: [UNSW Music Acoustics](https://www.animations.physics.unsw.edu.au/jw/frequency-pitch-sound.htm).
- Cents and comparative measurement: Alexander J. Ellis,
  [*On the Musical Scales of Various Nations* (1885)](https://soundandscience.net/texts/on-the-musical-scales-of-various-nations/)
  and the Wellcome Collection copy of Ellis's annotated
  [*On the Sensations of Tone*](https://wellcomecollection.org/works/rby988rq).
- Beat-frequency equation and tuning use:
  [OpenStax University Physics, "Beats"](https://openstax.org/books/university-physics-volume-1/pages/17-6-beats).
- Ideal-string modes and wave equation:
  [OpenStax University Physics, "Standing Waves and Resonance"](https://openstax.org/books/university-physics-volume-1/pages/16-6-standing-waves-and-resonance).
- Following one line: McAdams and Bregman,
  ["Hearing Musical Streams" (1979)](https://www.mcgill.ca/mpcl/files/mpcl/mcadams_1979_compmusj.pdf),
  for Dowling's tunes and for loudness; Huron,
  ["Tone and Voice" (2001)](https://doi.org/10.1525/mp.2001.19.1.1), principles 5 and 6, for
  pitch proximity, movement and the origin of part-writing rules.
- Monochord provenance:
  [Whipple Museum of the History of Science](https://www.whipplemuseum.cam.ac.uk/explore-whipple-collections/acoustics/monochord).
- Mersenne's experiments:
  [Stanford Encyclopedia of Philosophy, "Marin Mersenne"](https://plato.stanford.edu/entries/mersenne/).
- Sensory consonance and critical bandwidth: Plomp and Levelt,
  ["Tonal consonance and critical bandwidth" (1965)](https://pubmed.ncbi.nlm.nih.gov/5831012/).
- Cultural variation in consonance preference: McDermott et al.,
  ["Indifference to dissonance in native Amazonians" (2016)](https://www.nature.com/articles/nature18635).
- Missing-fundamental and pitch mechanisms: Oxenham,
  ["Pitch Perception" (2012)](https://pmc.ncbi.nlm.nih.gov/articles/PMC3481156/)
  and Oxenham,
  ["How We Hear" (2018)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5819010/).

`test/labs.test.js` independently checks the cents, beat-rate, ideal-string,
harmonic-component and metre calculations. DOM tests check that the same values
appear in the accessible text alternative.

---

## Issue 135 - why texts

Every topic's `why` gives the logical, acoustic or perceptual reason. A topic
with a historical or etymological reason carries it separately in `history`,
labelled "History" on the lesson page, and what the exam asks lives in `exam`.
`test/why-texts.test.js` fails if a `why` mentions the exam.

| Claim | Source |
|---|---|
| ♭ comes from the round b (soft hexachord, B♭); ♮ and ♯ from the square b (hard hexachord, B♮). | [Accidental (music)](https://en.wikipedia.org/wiki/Accidental_(music)); [Natural (music)](https://en.wikipedia.org/wiki/Natural_(music)) |
| Lippius is credited with *trias harmonica* in *Synopsis musicae novae* (1612). | [Johannes Lippius](https://en.wikipedia.org/wiki/Johannes_Lippius); Mutch, "The Triad in Dispute", *Music Theory Spectrum* (2020) |
| Interval numbers are an inclusive count, the unison being 1; the Greek 5th was *diapente*, "through five". | [Interval (music)](https://en.wikipedia.org/wiki/Interval_(music)) |
| The C sign for 4/4 is the mensural broken circle (*tempus imperfectum*), not a C for "common". | [Alla breve](https://en.wikipedia.org/wiki/Alla_breve); [LilyPond glossary: mensuration sign](https://lilypond.org/doc/v2.26/Documentation/music-glossary/mensuration-sign) |
| Debussy marked *La fille aux cheveux de lin* "Très calme et doucement expressif". | [La fille aux cheveux de lin](https://en.wikipedia.org/wiki/La_fille_aux_cheveux_de_lin) |
| Mediant: "in the middle", halfway between tonic and dominant; submediant halfway between tonic and the subdominant below. | [Mediant](https://en.wikipedia.org/wiki/Mediant); [Submediant](https://en.wikipedia.org/wiki/Submediant) |
| *Soudominant* in Dandrieu (1719); Rameau adopted *sous-dominante* in 1726 as the 5th below the tonic. | [Lester, *Compositional Theory in the Eighteenth Century*, ch. 4](https://music.arts.uci.edu/abauer/5.2/readings/Lester_Compositional_Theory_Eighteenth-Century_Ch_4.pdf); [Christensen, *Rameau and Musical Thought*](https://music.arts.uci.edu/abauer/5.2/readings/Christensen_Rameau_and_Musical_Thought_in_the_Enlightenment_Ch%202_3.pdf) |
| Vogler used Roman numerals in 1778; Weber popularised them (1817-21) with upper and lower case for chord quality. | [Roman numeral analysis](https://en.wikipedia.org/wiki/Roman_numeral_analysis); [Gottfried Weber](https://en.wikipedia.org/wiki/Gottfried_Weber) |
| "Secondary dominant" in Piston's *Harmony* (1941); Riemann's *Zwischendominante*. | [Secondary chord](https://en.wikipedia.org/wiki/Secondary_chord) |
| *Tenor* from *tenere*, holding the main melody; *alto* from *altus*, higher than the tenor. | [Etymonline: tenor](https://www.etymonline.com/word/tenor) |
| *Mordent* from Italian *mordente*, "biting"; *cadence* from Latin *cadere*, "to fall". | [Merriam-Webster: mordent](https://www.merriam-webster.com/dictionary/mordent); [Wiktionary: cadenza](https://en.wiktionary.org/wiki/cadenza) |
| Beethoven's Op. 101 markings are in German, read at the time as German-minded. | [BU Beethoven Center, critical reception Opp. 101-111](https://www.bu.edu/beethovencenter/files/2020/07/crit_recep_beethoven_op101_to_111_jul27c.pdf) |
| Listeners, infants and trained musicians included, encode the higher of two simultaneous voices more strongly. | Marie & Trainor (2013); [Trainor et al., *Hearing Research* (2014)](https://trainorlab.mcmaster.ca/publications/pdfs/High%20voice%20superiority%20effect%20Hearing%20Research%202014.pdf) |

Claims removed because no source supported them:

- Harpsichordists ornamented notes *to prolong them* because the instrument
  cannot sustain. Ornamentation was a general Baroque vocal and instrumental
  practice; the lesson now says only that.
- Fauré marked his scores in French, and French markings were "national pride".
  The text now names Debussy and Ravel and gives no motive. A claim that
  Schumann marked his piano works in German was also left out, unverified.
- "Dominant" named for its pull to the tonic. The lesson now explains the
  degree names by position, and makes no claim about where the word
  "dominant" itself comes from, which the sources checked do not settle.
- The tritone in V7 has a "built-in directional pull" no other interval has.

---

## Harmony names in the lesson steps

| Claim | Source |
|---|---|
| At Grade 6 the notes of melodic decoration to recognise are unaccented and accented passing notes, diatonic and chromatic auxiliary notes, the appoggiatura, the note of anticipation, the changing note (échappée) and grace notes. | [The specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), "Notes of melodic decoration identification and recognition" |
| An échappée is reached by step from a chord note and left by a leap the other way to a chord note. | [Nonchord tone](https://en.wikipedia.org/wiki/Nonchord_tone) |
| "Changing notes" can also mean a pair of non-chord notes either side of a chord note. | [Changing tones](https://en.wikipedia.org/wiki/Changing_tones) |
| A suspension may be tied from the chord before or sounded again, and resolves down by step. | [Nonchord tone](https://en.wikipedia.org/wiki/Nonchord_tone) |
| When the Neapolitan 6th moves to V, its flattened 2nd falls to the leading note; its bass is the note usually doubled. | [Neapolitan chord](https://en.wikipedia.org/wiki/Neapolitan_chord) |
| A German 6th moving straight to V makes parallel 5ths, which moving to a cadential 6/4 first avoids. | [Augmented sixth chord](https://en.wikipedia.org/wiki/Augmented_sixth_chord) |
| In a minor key the 7th chord on the supertonic is half-diminished, written iiø7. | [Half-diminished seventh chord](https://en.wikipedia.org/wiki/Half-diminished_seventh_chord) |

---

## Writing in four parts

| Claim | Source |
|---|---|
| Grade 6 sets writing specified chords, in four parts for voices or for keyboard, above a given bass of about four bars. The chords to write are triads in any position and the 6/4 - 5/3; writing with 7ths starts at Grade 7. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), pp.14 and 19 |
| The choice between voices and keyboard is the candidate's. | The same specification, p.14 |
| For keyboard, the right hand plays the three upper parts over the bass in the left, and they span no more than an octave. The top part's stem points up, and the two parts under it share one that points down. Parallel 5ths and octaves are avoided between any pair of parts. That the top three parts have no fixed ranges is our own rule. | [Composing in basso continuo style](https://human.libretexts.org/Bookshelves/Music/Music_Theory/Open_Music_Theory_1e_(Wharton_and_Shaffer_Eds)/02%3A_Voice-Leading_and_Model_Composition/2.10%3A_Strict_Four-Voice_Composition_-_Composing_in_basso_continuo_Style) |
| Ranges: bass E2 to D4, tenor C3 to G4, alto G3 to D5, soprano C4 to G5. They are approximate, so a tone past the end of one is only advised against. | [Voice-leading errors, discussion](https://intmus.github.io/inttheory22-23/10-intro-part-writing/a2-voiceleadingerrors.html) |
| Soprano and alto, and alto and tenor, stay within an octave. The tenor may be further from the bass. | [Rules of spacing](https://musictheory.pugetsound.edu/mt21c/RulesOfSpacing.html) |
| The root is usually doubled, or the bass of a 6/4. Doubling a major 3rd is weaker. | [Summary of doubling rules](https://musictheory.pugetsound.edu/mt21c/SummaryOfDoublingRules.html); [voice-leading errors](https://intmus.github.io/inttheory22-23/10-intro-part-writing/a1-voiceleadingerrors.html) |
| The leading note and the 7th are not doubled. Only the 5th may be left out. That a diminished triad needs its 5th is our own rule, as without it the chord is no longer diminished. | [Voice-leading errors, discussion](https://intmus.github.io/inttheory22-23/10-intro-part-writing/a2-voiceleadingerrors.html) |
| The leading note rises to the tonic, but in an inner part may fall to the 5th of the key, or by step as part of a falling line. A 7th falls by step. | [V7 to I voice-leading](https://musictheory.pugetsound.edu/mt21c/V7toIVoiceLeading.html); [voice-leading errors, discussion](https://intmus.github.io/inttheory22-23/10-intro-part-writing/a2-voiceleadingerrors.html) |
| No two parts move in parallel 5ths, octaves or unisons, or from a 5th to a 5th by contrary motion. | [Objectionable parallels](https://musictheory.pugetsound.edu/mt21c/ObjectionableParallels.html); [consecutive fifths](https://en.wikipedia.org/wiki/Consecutive_fifths) |
| An exposed (hidden) 5th or octave is reached by two parts moving the same way. It matters most in the outer parts with a leap on top, and practice varied, so the app only advises against it. | [Consecutive fifths](https://en.wikipedia.org/wiki/Consecutive_fifths); [voice leading](https://en.wikipedia.org/wiki/Voice_leading) |
| Parts do not cross. Overlap, where one part moves past where its neighbour was, is mostly avoided, so the app only advises against it. | [Voice crossing](https://en.wikipedia.org/wiki/Voice_crossing) |
| Parts avoid augmented intervals. | [Rules of melody](https://musictheory.pugetsound.edu/mt21c/RulesOfMelody.html) |

---

## Composing a melody

| Claim | Sources |
|---|---|
| The Grade 6 task gives an opening and a choice of instrument, asks for eight to ten bars, and may ask for a move to the dominant, subdominant, relative major or relative minor. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), p.14 and p.19 |
| Large leaps are balanced by a change of direction, augmented and diminished leaps are avoided, and the leading note rises to the key note. | [Rules of melody](https://musictheory.pugetsound.edu/mt21c/RulesOfMelody.html), University of Puget Sound |
| Eight bars usually make two four-bar phrases. The first often ends open, on the dominant. One high point comes about two thirds of the way through, and the opening's rhythms return. Dynamics and articulation are expected. | [Grade 6 composition](https://mymusictheory.com/composition/composition-abrsm-grade-6/), a teacher's guide |
| In a single line, the note that the new key alters is what shows the move. | [Close keys](https://mymusictheory.com/modulation/close-keys/), the same guide |

These are conventions, not laws, so a melody that breaks one is given advice and is not marked wrong. Three choices are the
app's own, as no source read gives a rule: a leap of a 7th or of more than an octave counts as hard to sing, a melody may close on
any note of the tonic chord, and the range offered stops three ledger lines from the stave, or sooner where the instrument does.

## Writing over a given harmony

| Claim | Source |
|---|---|
| Grade 7 sets figuring a bass under a melody, rewriting a passage with suspensions and other decoration, and continuing a solo over a keyboard part or composing over given chords. Grade 8 sets a Baroque trio sonata passage over a figured bass, a keyboard piece from an outline, and a melody from its opening for a chosen instrument. The keyboard piece assumes some knowledge of composers' styles from Haydn's time onwards. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), pp.14-15 |
| Broken chords in the left hand (an Alberti bass is one kind) are typical of keyboard music of the Classical era, and of Mozart's above all. | [Alberti bass](https://en.wikipedia.org/wiki/Alberti_bass) |
| A waltz by Schubert may have a bass note on the first beat and then chords in the left hand, the usual pattern of a waltz. | [Waltz no. 6 in B minor](https://enc.piano.or.jp/en/musics/45696); [Waltz](https://en.wikipedia.org/wiki/Waltz_(music)) |
| In nocturnes by Field and Chopin the left hand spreads each chord over about two octaves, held by the pedal, often with one chord to two beats. | [Chopin's Nocturne in E minor](https://fass.open.ac.uk/sites/fass.open.ac.uk/files/files/music/A%20Level%20Music%20Chopin%20Nocturne%20Em%20Op72%201.pdf) |
| Schumann's Album for the Young, op. 68, has a chorale, no. 4. | [Album for the Young](https://en.wikipedia.org/wiki/Album_for_the_Young) |
| A suspension has a preparation, the held note and a resolution, on a weaker beat. A dissonant one resolves down by step. A retardation resolves up. | [Suspension](https://musictheory.pugetsound.edu/mt21c/Suspension.html) |
| At Grade 7 the figures added to a bass show the chords and how the inner parts move. Its figures include 9-8, 7-6 and 4-3, alone or over another figure, with any signs they need, and its chords the Neapolitan 6th and the diminished 7th in every position. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), pp.14 and 19 |
| Suspensions are named by the intervals of the held note and its resolution above the bass: 9-8, 7-6 and 4-3. | [Suspension](https://musictheory.pugetsound.edu/mt21c/Suspension.html) |
| A diminished triad with a minor 7th is half-diminished, written ø: the 7th chord on the 2nd degree of a minor key and on the leading note of a major one. With a diminished 7th the chord is the diminished 7th. | [Half-diminished seventh chord](https://en.wikipedia.org/wiki/Half-diminished_seventh_chord) |
| The Neapolitan chord is mostly in first inversion, prepares the dominant, may go there by way of the cadential 6/4, and is far commoner in minor keys than major. | [Neapolitan chord](https://en.wikipedia.org/wiki/Neapolitan_chord) |
| Suspensions are typical of Corelli's trio sonatas, as are violins in parallel 3rds that then copy each other. | [Teaching notes on op. 3 no. 2](https://qualifications.pearson.com/content/dam/pdf/A%20Level/Music/2013/Teaching%20and%20learning%20materials/Unit%206%20-%2015.%20Corelli%20-%20Trio%20Sonata%20in%20D,%20Op.%203%20No.%202%20movement%20IV.pdf) |
| In a minor key the 7th chord on the tonic takes its 7th from the natural minor. | [Diatonic seventh chords](https://milnepublishing.geneseo.edu/fundamentals-function-form/chapter/18-seventh-chords/) |

Our own rules: a note outside the chord is accepted if it can be named as decoration, the final note must belong to the last chord, and
parallel 5ths and octaves are marked only in the trio sonata, whose style avoids them. The rest is advice.

## Questions on scores

- What each instrument sounds against its part, by the key it is built in, with horns lower and the trumpet in D
  higher: [List of transposing instruments](https://en.wikipedia.org/wiki/List_of_transposing_instruments). As a check
  on the scores themselves, each transposing part was compared with the harmony around it: in nearly every one, the
  interval we use fits best of the twelve.
- The bass clarinet a major 9th lower in the treble clef, and the double bassoon an octave lower:
  [Transposing instrument](https://en.wikipedia.org/wiki/Transposing_instrument).
- Pairs of woodwind, horns and trumpets with timpani and strings as the orchestra of Beethoven's day:
  [Eastman School of Music](https://www.esm.rochester.edu/beethoven/?p=13). A core of oboes and horns with strings
  before that: [The Classical Orchestra](https://courses.lumenlearning.com/suny-musicappreciationtheory/chapter/the-classical-orchestra/).
- Dvořák wrote Op. 96 in 1893, with tunes in five-note scales:
  [its article](https://en.wikipedia.org/wiki/String_Quartet_No._12_(Dvo%C5%99%C3%A1k)).
- Mendelssohn wrote Op. 61 in 1842 for a production of the play:
  [its article](https://en.wikipedia.org/wiki/A_Midsummer_Night%27s_Dream_(Mendelssohn)).
- Bartók finished his first quartet in 1909 and his second in 1917:
  [list of his quartets](https://en.wikipedia.org/wiki/List_of_string_quartets_by_B%C3%A9la_Bart%C3%B3k). Janáček's
  second was [first published in 1938](https://imslp.org/wiki/String_Quartet_No.2%2C_%22Intimate_Letters%22_(Jan%C3%A1%C4%8Dek%2C_Leo%C5%A1)),
  so it is not used in scores.
- Fanny Hensel's quartet is H-U 277 in the catalogue of her works, not an opus:
  [Cambridge University Press](https://www.cambridge.org/core/books/hensel-string-quartet-in-e-flat/84CB341604C93A2E1DEB268C543A1340/listing).
- Music of the twentieth century often leaves major and minor keys behind:
  [Atonality](https://en.wikipedia.org/wiki/Atonality). The bars printed are checked for this, and nothing is said of a
  passage that keeps to one key.
- Schubert wrote over 600 songs: [his article](https://en.wikipedia.org/wiki/Franz_Schubert).
- Closely related keys are those one sharp or flat away at most, and a move to any other may turn on a note both
  share: [Hutchinson, key relationships](https://musictheory.pugetsound.edu/mt21c/KeyRelationships.html).
- The questions on texture and phrases list what the notes show, such as rests and how many staves play, and never say
  that a reading is right.

## Harmonising a melody

| Claim | Source |
|---|---|
| Grade 6 sets either naming suitable chords for a diatonic melody of about eight bars, in any key and any standard notation, or adding a figured bass to it. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), p.14 |
| Supertonic and subdominant chords tend to lead to the dominant, and the dominant to the tonic. The app advises against going back from V to IV or ii, but does not mark it wrong. | [Harmonic function](https://musictheory.pugetsound.edu/mt21c/HarmonicFunction.html) |
| Diminished triads are kept out of root position, and vii° is almost always in first inversion. vii°b is too weak for a strong cadence. The app only advises against a root position one. | [Rogers, harmony handout](https://myweb.fsu.edu/nrogers/Handouts/Harmony_Handout.pdf) |
| A 6/4 is used at a cadence, with a bass that passes by step or stays still, or where the same chord changes position. | [Types of six-four chords](https://musictheory.pugetsound.edu/mt21c/TypesOfSixFourChords.html); [second inversion](https://en.wikipedia.org/wiki/Second_inversion) |
| A perfect cadence is firmest with both chords in root position. | [Perfect authentic cadence](https://musictheory.pugetsound.edu/mt21c/PerfectAuthenticCadence.html) |
| A 7th falls by step, so V7d leads to Ib. In V7c the 7th may rise, so the app does not fault the melody for it. | [Prolonging tonic with inverted V7s](https://human.libretexts.org/Bookshelves/Music/Music_Theory/Open_Music_Theory_2e_(Gotham_et_al.)/04%3A_Diatonic_Harmony_Tonicization_and_Modulation/4.06%3A_Prolonging_Tonic_at_Phrase_Beginnings_with_V6_and_Inverted_V7s) |

| Consecutive 5ths and octaves are faults in contrary motion too. The app allows them, with advice, where the bass moves by a 4th or 5th. The bass keeps below the melody and avoids augmented intervals, on which the app only advises. | [Consecutive fifths](https://en.wikipedia.org/wiki/Consecutive_fifths); [voice crossing](https://en.wikipedia.org/wiki/Voice_crossing); [rules of melody](https://musictheory.pugetsound.edu/mt21c/RulesOfMelody.html) |

Advice against a written bass that leaps a 7th or more than an octave is our own rule. That decoration must take up no more than half the time a chord lasts is our own rule, to tell a decorated chord from a wrong one.

---

## Beaming offered as wrong

"Which bar has its notes grouped correctly?" never offers a bar as wrong when its
only fault is quavers joined over the beats of 3/4, or over the groups of 5/8 or 7/8.

| Claim | Source |
|---|---|
| In 3/4, several beats of quavers can be beamed together. | [Beaming rules, Kent State University](https://www.personal.kent.edu/~sbirch/Common/Encyclopedia/Rudiments/beaming_rules.htm) |
| LilyPond beams a full bar of quavers in 3/4 as one by default. | [Setting automatic beam behaviour](https://lilypond.org/doc/v2.25/Documentation/notation/setting-automatic-beam-behavior) |
| Dorico can beam all seven quavers of 7/8 together, or by 2+2+3. | [Beam grouping according to meters](https://www.steinberg.help/r/dorico-pro/5.1/en/dorico/topics/notation_reference/notation_reference_beaming/notation_reference_beaming_according_to_meter_c.html) |

No source was found that says whether joining all five quavers of 5/8 is right or
wrong, so the app does not mark it as wrong here.

"Beam these notes" (`JOINED_BEATS` in `src/rhythm-model.js`) accepts one beam over whole
beats of plain quavers:

| Claim | Source |
|---|---|
| In 4/4, four quavers on beats 1-2 or 3-4 can share a beam, but not four on beats 2-3. | [Beaming rules, Kent State University](https://www.personal.kent.edu/~sbirch/Common/Encyclopedia/Rudiments/beaming_rules.htm) |
| In 3/4, several beats of quavers can share a beam. | the same page |

No source checked mentions a whole bar of 2/4 under one beam by name. It is accepted as the
same length as the half bar of 4/4, and [OpenLearn, 3.6](https://www.open.edu/openlearn/history-the-arts/music/an-introduction-music-theory/content-section-3.6)
allows it for a complete bar of quavers. In 5/8 and 7/8 the question asks for groups of 2 and 3,
so one beam over the bar does not answer it.

Beams in the other metres (`beamUnit` and `unitLayouts` in `src/rhythm-model.js`, #438):

| Claim | Source |
|---|---|
| Notes that belong to one beat share a beam. | [OpenLearn, 3.6](https://www.open.edu/openlearn/history-the-arts/music/an-introduction-music-theory/content-section-3.6) |
| In 2/2, a beam may cover the first or second half of the bar but not cross the middle. | [Farmer, *Rhythmic Notation*](https://benfarmer.co.uk/wp-content/uploads/2014/08/Rhythmic-Notation.pdf) |
| By default LilyPond beams by the beat in 2/2, 3/2, 4/2, 6/4 and 9/4, across the whole bar in 3/8, and in two halves in 4/8. | [LilyPond's time signature settings](https://github.com/lilypond/lilypond/blob/master/scm/time-signature-settings.scm) |

Splitting the quavers of a minim or dotted-minim beat at any crotchet shows the beat, as does one
beam over the four quavers of 4/8, a bar as long as 2/4: both are marked right. Beams in 3/8 and 4/8
that each cover whole quaver beats show it too, so they are never offered as wrong. No source checked settles which beats quavers may be joined over in 5/4 and 7/4, so no
question there has two crotchet beats in a row of plain quavers. The rest is settled by the beat, as in any simple time.

---

## Spelling a chromatic scale

`checkChromatic` in `src/staff-check.js` counts notes by line or space, not by letter
name, so the two key notes, an octave apart, are counted separately.

| Claim | Source |
|---|---|
| Every line and space has at least one note and at most two, with none missed out. | [Clements Theory](https://www.clementstheory.com/study/the-chromatic-scale/), [Hello Music Theory](https://hellomusictheory.com/?p=2506435) |
| The harmonic chromatic scale writes the tonic and dominant once and the other notes in pairs. | [Clements Theory](https://www.clementstheory.com/study/the-chromatic-scale/) |

Neither source discusses a second note beside the key note, as in B♭ B♮ C. It is accepted
because it keeps their rule.

---

## Notes read at each grade

`pitches` in `src/syllabus/scope.js` holds these ranges. They are
read off the staves drawn in the pitches row of the specification's content table.

| Grade | Range | Source |
|---|---|---|
| 1 | Treble C4 to G5; bass F2 to D4. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), p.16 |
| 2 | Treble G3 to D6; bass B1 to F4: two ledger lines, and the space past the second. | The same |
| 3 | Treble E3 to F6; bass G1 to A4: three ledger lines, and the space past the third. | The same |
| 4 | Adds alto C3 to E5. | The same |
| 5 | Alto up to G5; adds tenor A2 to E5. | The same |

The alto range also shows B♯2, in brackets, which no question uses. From Grade 4 a melody moved by an
octave may go up to four ledger lines (p.17); the app keeps to three.

---

## Rests, double accidentals and clefs

| Fact | Source |
|---|---|
| Grade 3 adds the demisemiquaver and dotted semiquaver rests and triplet demisemiquavers. Grade 4 adds the breve rest, double-dotted rests, cancelling double sharps and flats, and the clefs instruments use. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), pp.13, 16 and 17 |
| One sharp, flat or natural cancels a double sharp or flat. Older music may add a natural. | [Accidental](https://en.wikipedia.org/wiki/Accidental_(music)); [LilyPond: Writing pitches](https://lilypond.org/doc/v2.24/Documentation/notation/writing-pitches) |
| Rests take dots as notes do. | [Dotted note](https://en.wikipedia.org/wiki/Dotted_note) |
| A silent bar of 4/2 may be shown by a semibreve rest or a breve rest, so no question marks either one wrong. | [Rest](https://en.wikipedia.org/wiki/Rest_(music)) |

---

## Instrument ranges

`SOUNDING_RANGES` in `src/content/data/instruments.js` backs the extract
questions on how many bars an instrument could play, and which of four instruments
suits a phrase, at the same pitch or an octave away. An instrument is a wrong answer for a
phrase that runs more than a whole tone past its usual range, as the right one keeps within its own.
A bar counts as one an instrument could not play only when it runs more than a whole tone below its
lowest note or above the highest that a source names for it (`HIGHEST_NAMED`, where that is higher
than the usual top), so a source's wider edge never flips an answer. No bar is called too low for
the trombone, whose pedal notes lie below its E2.

| Range (sounding) | Source |
|---|---|
| Violin G3 to E7 (E7 "may be considered a practical limit"). | [Violin](https://en.wikipedia.org/wiki/Violin) |
| Flute C4 to C7. | [Western concert flute](https://en.wikipedia.org/wiki/Western_concert_flute) |
| Oboe B♭3 to about G6. | [Oboe](https://en.wikipedia.org/wiki/Oboe) |
| Trumpet written F♯3 to C6; the B♭ trumpet sounds a whole step lower. | [Trumpet](https://en.wikipedia.org/wiki/Trumpet) |
| Bassoon from B♭1; writing "rarely calls for notes above C5". | [Bassoon](https://en.wikipedia.org/wiki/Bassoon) |
| Tenor trombone from E2 (without pedal notes); practical top F5, "more conservatively D5". | [Trombone](https://en.wikipedia.org/wiki/Trombone) |
| Tuba F1 to C4 "easily accessible on any size of tuba". | [Tuba](https://en.wikipedia.org/wiki/Tuba) |
| Double bass orchestral parts from E1 to G3. | [Double bass](https://en.wikipedia.org/wiki/Double_bass) |
| Viola from C3 to A6, its full compass (its range "lies mainly between C3 and G5"). | [Vienna Symphonic Library: Viola](https://www.vsl.co.at/academy/strings/viola) |
| Cello C2 to A5, leaving out harmonics. | [Vienna Symphonic Library: Cello](https://www.vsl.co.at/academy/strings/cello) |
| B♭ clarinet sounding D3 to B♭6, "to G6 in orchestral playing". | [Vienna Symphonic Library: Clarinet](https://www.vsl.co.at/academy/woodwinds/clarinet) |
| Horn in F sounding B1 to F5. | [Vienna Symphonic Library: Horn in F](https://www.vsl.co.at/academy/brass/horn-f) |
| Highest named: trombone B♭5. | [Trombone](https://en.wikipedia.org/wiki/Trombone) |
| Highest named: bassoon G5. | [Bassoon](https://en.wikipedia.org/wiki/Bassoon) |
| Highest named: tuba "at least C5". | [Tuba](https://en.wikipedia.org/wiki/Tuba) |
| Highest named: flute F♯7. | [Western concert flute](https://en.wikipedia.org/wiki/Western_concert_flute) |
| Highest named: double bass D5, near the end of the fingerboard. | [Double bass](https://en.wikipedia.org/wiki/Double_bass) |

---

## What the famous openings are heard on

`src/content/daily-motifs.js` plays each opening on an instrument that has it in the original, and
those for piano, or for an instrument the app has no sound for, on the piano. The cello suite, the
violin concerto, the canon for violins and the two songs say so in what they are.

| Opening | Heard on | Source |
|---|---|---|
| Mozart, Symphony No. 40 | Violin | [Indianapolis Symphony: Symphony No. 40](https://www.indianapolissymphony.org/backstage/program-notes/mozart-symphony-no-40/) |
| Haydn, "Surprise" Symphony | Violin, the first violins of the strings that open it | [Hollywood Bowl: Symphony No. 94](https://www.hollywoodbowl.com/musicdb/pieces/4078/symphony-no-94-surprise) |
| Tchaikovsky, Swan Lake | Oboe | [Boston Symphony: Swan Lake](https://www.bso.org/works/tchaikovsky-swan-lake) |
| Grieg, In the Hall of the Mountain King | Cello, with double basses and bassoons in the original | [Wikipedia](https://en.wikipedia.org/wiki/In_the_Hall_of_the_Mountain_King) |
| Beethoven, "Ode to Joy" | Cello, with double basses in the original | [Boston Symphony: Symphony No. 9](https://www.bso.org/works/symphony-no-9-in-d-minor-op-125-cho) |
| Smetana, The Moldau | Violin | [Listening guide: The Moldau](https://sites.google.com/view/musicinsociety/listening-guides/the-moldau-vlatava) |

## Layer 1 - what the automated test guards

`test/facts.test.js` reads the live data off `MTT.content.reference` / `MTT.music`
and asserts:

| Area | Check |
|------|-------|
| Interval ratios -> cents | just cents = `1200·log2(a/b)`; equal cents = nearest 12-TET semitone; "Equal is" delta = equal − just |
| Note frequencies | each Hz = `440·2^((n−69)/12)`; A4 = 440.00; octave doubles; "from A4" distances |
| Acoustic constants | equal semitone ≈ 1.0595 / 5.95%; Pythagorean comma ≈ 23.46c; syntonic comma 81:80 ≈ 21.51c; octave 2:1 |
| Interval semitones | each row's count matches its worked example via the engine |
| Order of sharps/flats | each sharp a perfect 5th above the last; flats the exact reverse |
| Key signatures | accidental counts + relative minors vs an independent canon of all 15 keys |
| Scale steps | engine's `SCALE_STEPS` vs canonical T/S patterns; each spans an octave |
| Chord spellings | every printed triad/7th spelling reproduces its named quality via the engine |
| Scale-degree names | reference names match the engine's degree order |

Verified to have teeth: changing a single cents value makes the suite fail.

---

## Layer 2 - prose fixes applied

**1. "Well-Tempered Clavier" was not equal temperament** (`ratios` note).
The text credited equal temperament with making the WTC possible. "Well
temperament" means a *circulating, unequal* temperament; equal temperament became
the keyboard standard only after Bach's death, and the WTC's point is that each
key keeps its own colour - which equal temperament erases. Rewritten to separate
the two. Source: *The Well-Tempered Clavier* / Werckmeister's 1691 coinage.

**2. French-terms note cited German composers** (`french` note).
The note introducing *French* markings illustrated them with Schumann and late
Beethoven, both of whom wrote *German* markings (and already appear, correctly, in
the German note). Examples changed to Debussy, Fauré, Ravel.

**3. "Medieval music heard 3rds as mild dissonances"** (`chordtypes` note).
Medieval theory classified thirds as *imperfect consonances*, not dissonances.
Reworded to "ranked 3rds as unstable *imperfect* consonances".
Source: medieval consonance/dissonance classification (Franco of Cologne onward).

**4. Mode names a "Renaissance" mislabelling** (`scales` note).
The misapplication of the Greek names is a ~9th-century medieval error (misreading
Boethius); the Renaissance contribution was *adding* Ionian/Aeolian. Changed
"Renaissance theorists" to "theorists from around the 9th century".

**5. "the only intervals you could end a phrase on"** (3 places: the
interval-quality contrast text, the g3 quality `why`, and the `intervals`
reference note). Stated as a timeless absolute, and the perfect 4th was later
reclassified as a dissonance. The absolute "only" was dropped and the claim tied
to early cadential practice.

**6. Minim / *minima* gloss** (`values` note). *Minima* means "the smallest";
the note now ties the gloss to the minim being the shortest note written *when it
first appeared* (14th c.), rather than implying notation never went smaller.

---

## Layer 2 - remaining simplifications

These are outside the issue 75 lab scope and remain candidates for a later pass.

- **Historical tuning range "~415 to ~444"** (A4 constant). The true spread is
  wider (~390 to >450 over history); the "~"/"anywhere from" hedge it. Could
  read "~415 (Baroque) to well above 444 in the 19th century".
- **Minor over-generalisations:** figured bass "the composer wrote only melody
  and bass" (true for continuo, not Baroque music generally); SATB as "Renaissance
  church choral writing" (origin correct; the teaching tradition runs through the
  Baroque Bach chorale); French/German markings driven by "national pride" (also a
  wish for more precise expressive nuance than Italian convention offered).

---

## Key signatures in each clef

The signs keep their order in every clef, and their zigzag too, except for sharps in
the tenor clef, which are arranged differently so that none needs a ledger line.
Source: the diagram of signatures in four clefs under
[Key signature](https://en.wikipedia.org/wiki/Key_signature). VexFlow engraves them the
same way, and `test/key-signature-lessons.test.js` holds the lesson's wording to the places drawn.

---

## Listed items that need questions of their own

| Claim | Source |
|---|---|
| Grade 2 sets triplets, and triplet note groups with rests. Its values run from the semiquaver to the minim. | [Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf), pp.16-17 |
| Grade 3 groups and beams every value set so far, in simple and compound time, which includes the demisemiquaver and dotted semiquaver. | [Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf), pp.16-17 |
| Grade 4 sets semiquaver, quaver and crotchet duplets, and Grade 5 quintuplets and sextuplets. | [Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf), p.16 |
| Grade 5 sets the grouping of notes and rests in 5/4, 7/4, 5/8 and 7/8. | [Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf), p.12 |
| Grace notes are listed apart from the acciaccatura at Grade 4, and again at Grade 6. | [Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf), pp.17 and 19 |
| The turn is also called an upper turn. | [Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf), p.17; [Grade 5 sample paper](http://web.archive.org/web/20240611060151/https://www.stjosephs.uk.net/wp-content/uploads/2023/08/music-theory-grade-5-sample-paper-200722.pdf), question 6.2 |
| Grade 5 intervals are printed with or without a key signature, and a melody to transpose may have a note outside its key. | [Grade 5 sample paper](http://web.archive.org/web/20240611060151/https://www.stjosephs.uk.net/wp-content/uploads/2023/08/music-theory-grade-5-sample-paper-200722.pdf), questions 4.1, 4.2 and 2.3 |
| Grade 6 lists the chromatic semitone (augmented unison), modern scores without key signatures, and melodies in more modern styles. | [Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf), pp.19-20 |

---

## What the aural tests say

| Claim | Source |
|---|---|
| At Grades 1 to 3 the pulse is clapped with a louder clap on the strong beats, and the time signature is not asked for. | [Practical specification](<https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf>), pp.46-47 |
| At Grade 1 one note changes, near the beginning or near the end. | [Practical specification](<https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf>), p.46 |
| Up to Grade 2 the starting note of the echoes is the tonic. Grade 3 says only "the starting note". | [Practical specification](<https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf>), pp.46-47 |
| The second feature is always character at Grade 4, and style and period at Grade 5. At Grade 6 the first is texture or structure. Grade 7 may ask about any two of eight. | [Practical specification](<https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf>), pp.48-51 |
| Sight-singing at Grades 6 to 8 has a brief preparation, when the candidate may sing aloud, and a second attempt if necessary. | [Practical specification](<https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf>), pp.50-52 |
| The key chord of a cadence is played before the first playing only. | [Practical specification](<https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf>), pp.50-52 |
| A cadence keeps its name with a chord inverted: Grade 8 lists inversions among the chords that form one. | [Practical specification](<https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf>), p.52 |
| Mozart's quartets have two catalogue numbers, as in K.80/73f and K.421/417b. | [List of string quartets](https://en.wikipedia.org/wiki/List_of_string_quartets_by_Wolfgang_Amadeus_Mozart) |
| The sixth section of Cello Suite No. 4's edition is Bourrée II. | [Suite 4](https://www.mutopiaproject.org/ftp/BachJS/BWV1010/bwv1010/) |

The specification gives no length or speed for the pulse passages. Ours have at least 12 beats and four bars, at 60 to 120 beats a minute.

---

## Where the grades draw the line

| Claim | Source |
|---|---|
| Grade 1 groups notes in a bar. The grouping of rests starts at Grade 2. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>) |
| Grade 3 asks for the harmonic and melodic forms of a minor scale, and does not name the natural minor. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>) |
| Grade 5 transposes for instruments in B♭, A and F, so by a major 2nd, minor 3rd or perfect 5th. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>) |
| Grades 4 and 5 number chords with capitals (I, II, IV and V), whether they are major, minor or diminished. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>); [Grade 5 sample paper](http://web.archive.org/web/20240611060151/https://www.stjosephs.uk.net/wp-content/uploads/2023/08/music-theory-grade-5-sample-paper-200722.pdf), 5.1 and 5.3 |
| Grade 6 has the supertonic 7th in root position and first inversion. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), pp.14 and 19 |
| Suspensions are first listed at Grade 7. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), p.19 |
| A sign in a figured bass is printed after its number, as in 6♯/4. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), p.19 |
| In the online exam, any piano or picture of a keyboard in the room must be covered, notes and books are not allowed, and blank paper may be used for working. | [Specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>), "Conduct of the exam" |

---

## What Grades 6 to 8 ask for

The lists of what is covered and what isn't (`src/content/exam-coverage.js`) follow the
[Music Theory specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf):
the harmonic vocabulary and question types for each grade on pp. 14-15, and the tables of exam content on
pp. 19-21, which add 5/4 at Grade 7 and V9, V11 and V13 at Grade 8. Each grade assumes the ones before it.

Pages 19-20 also list what questions on a score can ask at each grade: which ornaments, devices, directions and
kinds of instrument name. The app's lists in `src/content/data/directions.js` and
`src/content/data/foreign-names.js` follow them. Which instruments count as "common" is our choice.

- **Ornaments**: a line through a turn makes it inverted, and a sign above or below an ornament alters the note on
  that side. Several ways of playing one can be right
  ([My Music Theory](https://www.mymusictheory.com/for-students/grade-6/193-c7a-ornaments)), so the wrong answers use
  the wrong notes or another ornament's pattern, never the placing of a grace note before or on the beat.
- **V9, V11 and V13**: V9 leaves out its 5th, V11 its 3rd and 9th, and V13 its 5th, 9th and 11th. The 9th falls by
  step, the 11th stays and the 13th falls a 3rd
  ([My Music Theory](https://www.mymusictheory.com/harmony/extended-dominant-chords/)).
- **Devices**: Wikipedia on [sequence](https://en.wikipedia.org/wiki/Sequence_(music)),
  [imitation](https://en.wikipedia.org/wiki/Imitation_(music)),
  [augmentation](https://en.wikipedia.org/wiki/Augmentation_(music)),
  [diminution](https://en.wikipedia.org/wiki/Diminution), [pedal point](https://en.wikipedia.org/wiki/Pedal_point),
  [false relation](https://en.wikipedia.org/wiki/False_relation) and
  [Picardy third](https://en.wikipedia.org/wiki/Picardy_third).
- **Directions**: Wikipedia's [glossary of music terminology](https://en.wikipedia.org/wiki/Glossary_of_music_terminology),
  [tremolo](https://en.wikipedia.org/wiki/Tremolo) (each stroke stands for a beam) and
  [violin technique](https://en.wikipedia.org/wiki/Violin_technique) (0 for an open string, a small circle for a harmonic).
- **Natural harmonics**: an octave, a twelfth, two octaves, and two octaves and a major 3rd above each open string
  ([string harmonic](https://en.wikipedia.org/wiki/String_harmonic)).
- **Presto and prestissimo**: presto is quicker than allegro ([LilyPond glossary](https://lilypond.org/doc/v2.27/Documentation/music-glossary/presto)).
  A [Grade 3 sample paper](https://www.abrsm.org/sites/default/files/2023-09/music-theory-grade-3-sample-model-answers-200825.pdf) gives prestissimo as "very fast".
- **Instrument names**: [Dolmetsch Online](https://www.dolmetsch.com/musictheory29.htm) and
  [Frans Absil's list](https://www.fransabsil.nl/htm/instrum.htm).
- **Note names**: Wikipedia on [key signature names and translations](https://en.wikipedia.org/wiki/Key_signature_names_and_translations).

`test/score-reading.test.js` reads each question's stave by rules of its own, and checks that only the answer is there.

**Mock papers for Grades 6 to 8** (`src/core/mock.js`) take their form from the same specification: five questions
in the order of pp. 14-15, worth 15, 15, 20, 25 and 25 marks, with Distinction from 90, Merit from 80 and Pass from 66 (p. 25).
The exam lasts three hours, on paper with an invigilator, and candidates may not bring manuscript or other paper (p. 11). Question 4 prints
a short score and question 5 one for larger forces (p. 20). The specification marks harmony for its accuracy, and a melody also for its
shape, direction and unity of style (p. 27), but gives no marks for each part of an answer. How ours are shared out
(`src/writing-credit.js`), and the two scores in each question, are our choice.

---

## Grades on the Reference page

The grade beside each Reference entry (`src/content/reference-grades.js`) and the summary of each grade
(`src/content/grade-summary.js`) follow the same specification: the requirements by grade on pp. 12-15 and the tables on
pp. 16-21. `test/grade-summary.test.js` fails if an entry has no grade, or a summary for Grades 1 to 5 leaves out a point.

- **Figures for 7th chords** are at Grade 6. The requirements on p. 14 ask for the figuring of dominant and supertonic
  7ths there, though the table on p. 19 first lists those figures at Grade 7.
- **Intervals and degrees** are asked by number first (Grade 1, or Grade 2 for the minor 3rd and 6th that minor scales
  add), then intervals by type at Grade 3 and degrees by name at Grade 4.
- **Chord types** take the grade of the first chord that has that quality: a diminished triad is chord II of a minor key
  (Grade 5), an augmented one chord III (Grade 6), and a half-diminished 7th is ii7 of a minor key (Grade 6).
- **Bass clarinet**: p. 20 lists it at Grade 8, and says that Grade 7 scores may include it but ask nothing about it.
- **Background**: the natural minor scale, the modes, quadruplets, acoustics, and a few terms in no list have no grade.

---

## What comes before an aural test

From the [Piano Practical Grades specification 2025-26](https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf), pp. 45-52:

- Echoes to Grade 3, tests on a changed phrase, and melodies sung or played from memory: the key chord and
  the starting note (the tonic, for a changed phrase), then two bars counted in. Clapped echoes at Initial
  Grade have the count-in alone.
- Sight-singing at Grades 4-5: the key chord and the starting note, which is the tonic, then free time. The
  examiner plays and names the right note after a wrong one.
- Sight-singing at Grades 6-8: the key chord and the starting note, time to prepare, then both again with two
  bars counted in. A second attempt is allowed.
- Modulations at Grades 7-8: the starting key chord, named and played.
- The count comes once, before the first phrase. Each reply follows its phrase without a pause and in time.
  The specification gives the count no pitch, so ours is clicks.
- The pulse test at Grades Initial-3 has the candidate join in as soon as they can. No length or speed is given: our
  least of 16 beats and 10 seconds is a judgement.

`test/aural-hearing.dom.test.js` checks that practice plays what each question comes with. The music in the
aural lessons is ours, and `test/aural-hearing.test.js` checks its bars and part-writing.

---

## Spot-checked and confirmed correct

A large body of claims was verified accurate and left untouched, including: the
"C" time signature as the broken circle of *tempus imperfectum* (not "common");
*tempus perfectum* / Trinity; every note-value etymology (breve, semibreve,
crotchet < *crochet*, quaver); order of sharps as a 5ths chain; clefs as stylised
G/F/C letters; scale-degree name meanings; the dominant-7th's pull; figured-bass
dates; A4 = 440 = ISO 16; Pythagorean and syntonic comma definitions; critical
band ≈ a minor 3rd; JND ≈ 5-10 cents; hearing 20 Hz-20 kHz and piano 27.5-4186 Hz;
the numeric missing-fundamental spectrum examples; saxophone-as-woodwind and the
sound-production family rule; all transposing-instrument intervals; every Italian/
French/German term translation; every ornament and voice (SATB) etymology; the
interactive temperament explainer (which avoids the WTC error fixed above).

**Grouping of rests (#289).** A minim rest does not cover the two middle beats of
4/4, and in 3/4 a crotchet is followed by two crotchet rests rather than a minim
rest: [OpenLearn, *An introduction to music theory*, 4.2](https://www.open.edu/openlearn/history-the-arts/music/an-introduction-music-theory/content-section-4.2).
Writers differ on a minim rest that opens a bar of 3/4, so the drills never ask
about one.

**Grouping of rests in the other metres (#438).** `restFault` in `src/rhythm-model.js`
marks a rest only for hiding a beat in one of these ways:

| Claim | Source |
|---|---|
| A beat that has begun is finished with its own rest before the next beat's: after a crotchet and a quaver in 3/4 come a quaver rest and a crotchet rest, not a dotted crotchet rest. | [OpenLearn, 4.2](https://www.open.edu/openlearn/history-the-arts/music/an-introduction-music-theory/content-section-4.2) |
| The same goes for compound time, where a silent beat is a dotted crotchet rest, or a crotchet rest and then a quaver rest. In 12/8 a dotted minim rest may cover the first or last two beats. | [OpenLearn, 4.3](https://www.open.edu/openlearn/history-the-arts/music/an-introduction-music-theory/content-section-4.3) |
| In 3/8 and 3/2, as in 3/4, beats 2 and 3 have a rest each. In 4/2, as in 4/4, beat 3 must be easy to see. A silent beat takes one rest rather than several. | [My Music Theory, *Adding Rests*](https://mymusictheory.com/rhythm/adding-rests/) |
| The beat should always be visible, so a note that would hide it is split and tied. | [Birch, *Beaming Rules*](https://www.personal.kent.edu/~sbirch/Common/Encyclopedia/Rudiments/beaming_rules.htm) |

`noteFault` applies the last of these in compound time only, to a note that runs on into another
beat without filling whole beats, such as a minim in 6/8. Simple time has many ordinary
syncopations, so no note there is marked. A dotted rest that starts on beat 1, or on beat 3
of four, and ends partway through a later beat is not marked either: [Farmer](https://benfarmer.co.uk/wp-content/uploads/2014/08/Rhythmic-Notation.pdf)
allows one at the start of a bar of 4/4, and writers differ on others. The questions that ask for
rests alone do mark it, because they ask for each beat to be shown.

Writers differ on whether the last two quavers of a compound beat take two quaver rests or
one crotchet rest, so both are marked right, and the app writes two quaver rests. The groups
of 5/8 and 7/8 vary, so no rest there is marked for hiding one.

**Where a binary form ends (#344).** The first part may close in the home key or
in another, most often the dominant or, in a minor key, the relative major. The
second part nearly always closes with a perfect cadence in the home key:
[Burstein and Straus, *Concise Introduction to Tonal Harmony*, phrase and binary form](https://music.arts.uci.edu/abauer/6.1/notes/Phrase_and_Binary_Form%20_Burstein__Straus_Concise_Introduction_to_Tonal_Harmony.pdf).
Generated AB pieces therefore end at home.

**The 7th in a minor melody (#358).** Raising the 7th gives a minor key a leading
note, which establishes the tonic by ear:
[Sharkey, *Equipping the Musical Ear*, 5.2.2](https://human.libretexts.org/Courses/Sierra_College/Equipping_the_Musical_Ear/05%3A_Minor_Keys/5.02%3A_Three_Forms_of_the_Minor_Scale/5.2.02%3A_Harmonic_Minor).
Going up, the 6th is raised as well to avoid an augmented 2nd, and both are
natural coming down:
[5.2.3](https://human.libretexts.org/Courses/Sierra_College/Equipping_the_Musical_Ear/05%3A_Minor_Keys/5.02%3A_Three_Forms_of_the_Minor_Scale/5.2.03%3A_Melodic_Minor).
Generated minor lines raise them only on the way up to the tonic.

**Grade 6 harmony (#457).** [The specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>)
(p.14, and the harmonic rows on p.19) asks for 5/3, 6/3 and 6/4 chords on any degree of a major or
minor key, harmonic and melodic, the figuring for them, the four cadences, the 6/4 - 5/3 progression and
modulation to related keys.

- An accidental with no number belongs to the 3rd above the bass:
  [Open Music Theory, figured bass](https://viva.pressbooks.pub/openmusictheory/chapter/figured-bass/).
- In the cadential 6/4 the 6th falls to a 5th and the 4th to a 3rd over the dominant, on a stronger beat than
  the V that follows: [Open Music Theory, cadential 6/4](https://viva.pressbooks.pub/openmusictheory/chapter/cadential-64/).
- Closely related keys have signatures that differ by one sign at most:
  [Hutchinson, key relationships](https://musictheory.pugetsound.edu/mt21c/KeyRelationships.html).
- In minor keys, III+ is rare, and triads with the raised 6th are much less frequent than those with the
  lowered 6th: [Journal of Music Theory Pedagogy](https://journals.ou.edu/jmtp/article/download/539/1176/1168).

**Phrases in two or three parts (#361).** For the Grade 6 to 8 memory tests the
practical specification (2025-26, aural requirements) says the phrase is played
twice, the line sung back is within an octave, and the key is major or minor with up
to three sharps or flats. It gives no length. The four bars of two beats used here
are our choice, with 6 to 8 notes.

**Phrases to echo, compare and remember (#450, #451).** From the
[practical specification](https://www.abrsm.org/sites/default/files/2024-06/Piano%202025%20&%202026%20Prac%20syllabus%2020240524_access.pdf),
pp. 46-49. Echoes: one bar of 4/4 at Initial Grade, two bars at Grades 1 to 3; the
starting note is the tonic up to Grade 2; the range is tonic to mediant (Initial and
Grade 1), tonic to dominant (Grade 2), then an octave. Changed phrases are two bars
at Grades 1 and 2 and up to four at Grade 3, and at Grades 2 and 3 the change is
identified "by describing it, or singing/clapping". Grade 3 names two features before
the piece and mentions no second playing. Grades 4 and 5 ask for the same melody from
memory, within an octave. No number of notes, time (after Initial Grade) or rhythm is
given for any of these, nor a length for the melody: those, and the step up at Grade
5, are our choice. Tempo is "becoming slower/faster, or staying the same".

**Initial Grade (#452).** The practical specification above sets aural tests for Initial
Grade. The [theory specification](<https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20[2023%20rebrand].pdf>)
covers Grades 1 to 8 only, so the app gives Initial Grade no theory.

**A second attempt at a melody from memory (#372).** The same specification has the
Grade 4 and 5 melody played twice, then, if necessary, played again for a second
attempt: one more playing, as at Grades 6 to 8. In the Grade 1 to 3 test of a
changed note or rhythm, the further hearing is of both versions.

**Which clef to sight-sing from (#383).** The same specification lets the candidate sing
from treble or bass clef in every sight-singing test, Grades 4 to 8. At Grades 4 and 5 the
notes are in free time and begin and end on the tonic. It does not mention octaves: placing
the bass-clef line an octave below the treble one is our choice, to suit a lower voice.

**Which way stems go (#402).** Stems go down from notes above the middle line, on the
left of the notehead, and up from notes below it, on the right:
[Open Music Theory, notation of notes](https://viva.pressbooks.pub/openmusictheory/?p=29).
On the middle line either way is allowed, and down is the usual choice. A beamed group
follows the average of its highest and lowest notes, which is the side of whichever is
further from the middle line, and a stem is about an octave long:
[Stem (music)](https://en.wikipedia.org/wiki/Stem_(music)). Where those two are equally far,
sources differ. The app goes by the side with more notes, as in
[this engraving discussion](https://musescore.org/en/node/113221), and no question asks
about such a group. The specification lists grouping and beaming but never mentions stems.

**Ear training (#277).** For ear training, 3rds, 4ths, 5ths, 6ths and octaves count as
consonant, and 2nds, 7ths and the tritone as dissonant, which is heard as unstable:
[Sharkey, *Equipping the Musical Ear*, 6.4](https://human.libretexts.org/Courses/Sierra_College/Equipping_the_Musical_Ear/06%3A_Intervals/6.04%3A_Consonant_vs._Dissonant).
It adds that counterpoint often treats the 4th as dissonant, so the lessons say only that a 4th
sounds open. The grade each interval and chord falls in, and the order (rising, then falling,
then together), are our choice: the practical specification asks for no chord by name before the
cadence chords of Grades 7 and 8, and never for an interval.

**What the exam asks about intervals (#440).** The
[specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf),
p. 16, lists melodic intervals, above the tonic only up to Grade 3 and between any two diatonic notes at
Grade 4. At Grade 5 it adds chromatic and compound intervals, and gives each compound two names ("10th or
compound 3rd"). It limits none of them to one clef. The only inversions it lists are of chords, so
inverting an interval is marked as an extra.

**Grade 5 chords and ornaments (#443).** The
[specification](https://www.abrsm.org/sites/default/files/2023-09/Music%20Theory%20Qual%20Spec%20April%202023%20%5B2023%20rebrand%5D.pdf),
p. 13, sets chords I, II, IV and V in root position (a), first inversion (b) and second inversion (c); the choice of chords
at the cadences of a simple melody in C, G, D or F major; and signs for written-out ornaments, not the
other way round.

- A passing note moves by step between two chord notes, and may be off the beat or on it:
  [Hutchinson, passing tones](https://musictheory.pugetsound.edu/mt21c/PassingTones.html). The app never puts one
  first or last in a group.
- ii and IV commonly lead to V, as in I-ii-V-I and I-IV-V-I:
  [Hutchinson, harmonic function](https://musictheory.pugetsound.edu/mt21c/HarmonicFunction.html).
- Written out, a mordent on a crotchet is two demisemiquavers and a dotted quaver, a turn above a note is four
  notes that fill its value, an acciaccatura is as short as a demisemiquaver, and an appoggiatura takes half of a
  note, or two thirds of a dotted one: [MyMusicTheory, ornaments](https://www.mymusictheory.com/for-students/grade-6/193-c7a-ornaments).
  Sources differ on whether an acciaccatura comes on the beat or just before it. The app writes it on the beat, so
  that the bracket holds the ornament and its note, and no question asks which is right.

**Break the rules.** Theorists of the Renaissance to Romantic periods thought parallel 5ths and octaves
destroyed the independence of the parts:
[Hutchinson, objectionable parallels](https://musictheory.pugetsound.edu/mt21c/ObjectionableParallels.html).
Johannes de Garlandia (about 1300) as the first theorist to prohibit them, though singing in parallel
5ths had been common, is from [Consecutive fifths](https://en.wikipedia.org/wiki/Consecutive_fifths),
which cites Drabkin in Grove Music Online; the treatise itself was not consulted. In chorale style
the leading note rises to the key note, and at a cadence it may fall to the 5th of the chord:
[ChoraleGUIDE](https://choraleguide.com/vl-leadingnotes.php). Debussy's *La cathédrale engloutie* (1910)
begins with parallel 5ths: [its article](https://en.wikipedia.org/wiki/La_cath%C3%A9drale_engloutie).
The four chords are ours, and `test/labs.test.js` checks that each version has only the fault it names.

**Credits of Mutopia's pieces.** Some sources name the wrong composer, work or key, and
`scripts/excerpts/mutopia.py` corrects them or leaves them out. The chorale preludes BWV 692 and 693
are by J. G. Walther: [Bach Cantatas](https://bach-cantatas.com/CM/Ach-Gott-und-Herr.htm) and the
[notes on BWV 690-713 at IMSLP](https://imslp.org/wiki/Chorale_Preludes,_BWV_690-713_(Bach,_Johann_Sebastian)),
though IMSLP's own list of works says only "probably" for 693. BWV 751 is called spurious in its source.
The prelude BWV 999 is in C minor in its one 18th-century manuscript, and the source has it in D minor, as guitarists play it:
[its article](https://en.wikipedia.org/wiki/Prelude_in_C_minor,_BWV_999). Dvořák's *Romantic Pieces* are Op. 75, not Op. 4:
[the Dvořák site](https://www.antonin-dvorak.cz/en/work/romantic-pieces-for-violin-and-piano-op-75-b150/).

**The motif on the first screen.** The opening of Beethoven's Fifth Symphony is in C minor and 2/4, *Allegro con brio*,
minim = 108: a quaver rest, three quaver Gs and a minim E flat under a pause, as printed in the score extract in
[its article](https://en.wikipedia.org/wiki/Symphony_No._5_(Beethoven)); the first edition was not consulted. The app leaves out
the *ff*, and the length of the pause is ours.

---

## How to verify

```
npx vitest run test/facts.test.js test/labs.test.js
npm run check
```
