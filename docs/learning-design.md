# Learning design

[Developer docs](README.md)

What the app does for a learner, and why it works that way.

## Practice, lessons and exams

- **Encore** - a session ends with a passage of real music that has something just
  practised (`meta.practised` on the question), chosen from the excerpts' checked facts and printed markings
  (`core/encore.js`). Skills answered correctly come first, a piece the session used is
  passed over, and with no true match there is no card.
- **Diagnostic feedback**: a wrong answer explains the *likely confusion* (e.g. "right
  number, wrong quality: a major 6th vs a minor 6th differ by a semitone"), not just
  "wrong".
- **Spaced repetition** tracks independent learning objectives inside each topic, so
  cadence choice can be weak while chord recognition is strong. Measured performance
  counts more than self-report. Weak and overdue objectives come first in review, and a
  missed one alternates with new material, so it comes back within days even while a
  grade still has plenty you haven't met. A miss, or a partly right answer to a skill that was due, brings
  it back by the next day, however well it was known. Only a right answer on a later day puts a miss right
  ([why](#research-behind-the-schedule)).
- **What needs work is judged on recent answers** (`srs.recentAccuracy`). Each answer counts 0.8 times as much as the one after
  it, so early mistakes stop counting against a skill, and a long good record doesn't hide a slide. However often a skill was missed, about four right answers in a row,
  each on a day it is due, stop it being marked "Needs work" (more if the learner marks their own). One known well is marked after two misses in a row, not one. The
  order of "Practise next", the estimated level and the suggestion to step back a grade use the same figure
  ([why](#research-behind-the-schedule)). "Overall accuracy" on Progress is over every answer, and "Patterns in your mistakes" covers four weeks.
- **A second go at what has to be memorised**: a term, sign or name that is missed is asked once more in the same session, after at least
  three other questions and in another form where there is one (`core/second-go.js`). It asks only what the first answer's feedback
  explained, and is left out if a question in between would answer it. It replaces a question on a skill that isn't due, or failing that
  the due one in the highest box, but never another new or missed skill, an item not met or last missed, or a stretch question. A
  session of 5 or 10 has at most one and a session of 20 two. It changes no score, schedule, item record or grade, and
  the learner is told so. Rules, such as intervals and scales, get none ([why](#research-behind-the-schedule)).
- **A skill that keeps being missed gets help, not more of the same.** A skill is *stuck* once five of the last seven
  days it was asked were misses, the latest among them (`srs.isStuck`). Only the first answer of each day counts, so a long drill can neither
  cause this nor hide it. A sung or clapped answer marked partly right counts as a miss, as it does on screen. Practice then leaves a day between tries, offers the lesson above the question, and at the end of the session
  suggests the lesson and an easier skill: one it builds on, or the same skill at a lower grade, that isn't secure
  yet or stuck too. With fewer than three other skills, as Initial Grade can have, the stuck one tried longest ago comes back early. A right answer on a later day ends it. Drills the learner chooses are never limited.
- **Known skills from lower grades step aside**: from Grade 3 up, more can fall due each day than a session
  holds. A lower-grade skill never yet missed is most likely known, so a right answer makes it wait at least four days
  (box 3) rather than climbing there one box at a time. After a miss it climbs like any other. The boxes it skipped
  count towards the learner's level only once it is answered right again when next due.
- **New work eases off while reviews pile up**: a *backlog* is more than two sessions' worth of begun skills due
  (`core/backlog.js`). During one, the next grade gets its smallest share of a theory session, 10% or one question, in place of up to 40%.
  Theory and aural sessions also keep one place, not up to 30%, for unmet items of skills that aren't due. Neither stops: moving up
  automatically depends on the first, and meeting every item on the second.
- **Sessions too short to keep up**: when a backlog has waited through two weeks of steady practice, Home names the subject, says that
  longer or extra sessions would help, and offers the longer lengths. The two weeks start again after a change of grade or
  session length, or a week off, so a new length gets a fair try and a break isn't taken for short sessions. Declining keeps the note away for good.
- **Every item of a skill comes round**: a skill such as musical terms is a list to learn,
  and one such as key signatures is a rule to apply in every key. Motif remembers which
  items you have met and missed, and chooses each question for the item that needs it most:
  one you missed, then one you haven't met, then one not asked for a while. Up to 30% of a
  session goes to missed and unmet items of skills that aren't due, once every skill in the
  grade has been tried. Short lists are left partly to chance, so that what you haven't been asked
  is no clue to an answer. Where the answer names the item, any question that offers it as a
  choice will do, and each form of question keeps its usual share, for the same reason. A
  list such as terms is secure only once half its items were right when last asked, and a
  rule once four different cases were.
- **Lists get places of their own until half known**: a list has one card, so its reviews alone would ask about one of
  its many terms every few days. While fewer than half its items were right when last asked, 15% of a theory
  session (one question in 5, two in 10, three in 20) goes to items of such lists, most needed first and the working grade before those below. They
  are asked whether or not the list is due, during a backlog too, and in every session of a day, since each is a different item. As most of a list is
  new until then, no answer on it counts towards the working grade's score, which would otherwise pull good learners down a grade. The
  working grade's new skills, and missed ones, still come first ([why](#research-behind-the-schedule)).
- **Your level** - a card on Progress shows the grades you practise at beside the level
  your results suggest: the highest grade you've *demonstrated* (enough of the grade's
  curriculum objectives confirmed by repeated evidence, high enough mastery, all lower
  grades solid too), computed locally from your practice (`analytics.estimatedLevel`).
  Objectives the app has no questions for count as not yet demonstrated, so the level
  stops at the highest grade the app can assess and only names any higher grades
  you've started. It's an estimate, not an assessment. A short level check, there and in
  Settings, suggests a grade to practise theory at.
- **Lower-grade interleaving** - a higher-grade session always mixes in a diagnostic slice
  of lower-grade questions, so the app can see what you *do* know even when the
  grade-level questions are hard.
- **Grade intros** (Grades 1-8) - what the app teaches at a grade as short chapters: a
  lesson on one skill, then a question to try, with hints. The question always uses
  something the step taught, and nothing a later step teaches. Unscored, saved step by
  step, and open to any grade. Grade 1 opens with a chapter for someone who has never
  read music: pitch, letter names, the staff, clefs, beat, bar and key note.
- **Writing, not just choosing** - where two objectives are equally due, a session
  alternates one you answer by writing on the staff with one you answer by choosing,
  so four to six of the ten questions in a new learner's first theory session at any
  of Grades 1-5 are written answers.
- **What a skill builds on comes first** - the curriculum manifest lists each skill's
  prerequisites, and `FIRST_TAUGHT` which skill introduces each idea. New skills at a
  grade wait for the ones they build on, so accidentals, then tones and semitones, come
  before the first scale. This outranks taking the strands in turn. A learner is taken to
  know the grades below the one they chose, and stretch
  questions come first from skills whose groundwork at the working grade has been met.
- **Teaching before asking** - until a theory skill of the working grade has been answered
  correctly, Home leads with the grade's intro. A theory session with under half right
  offers it too, and so does a level check that ends without a secure grade.
- **A fair turn for every kind of question** - new skills are taken from the strands in
  turn, so terms, signs and score reading start alongside notes and rhythm.
- **Questions on a printed extract** for Grades 1-5 match the music-in-context
  section in size and form: five one-mark parts at Grades 1-3 and ten at Grades 4-5,
  mixing true-or-false statements, sentence completions, single choices and numbers
  to find, on a melody, a passage for a named instrument or (Grade 5) a two-stave
  piano piece. The music stays on screen, and can be played, while the parts take
  turns beside or below it; numbered tabs go back over the ones answered.
- **The answer is shown on the music.** Once a question about printed music is answered,
  the notes that settle it are ringed, so a learner who counted three major 3rds sees
  where all four are. What could be taken for it is ringed in a dashed line and named,
  such as a minor 3rd among major 3rds, but only where it is a mistake people make by looking. This covers extracts, scores and single
  questions that ask for something in a melody, scale or passage, in practice, lessons,
  the level check, the review of missed questions and mock results. Nothing is ringed before the answer.
  The rings, what they mean and the explanation are seen together: a single question repeats its stave in the feedback,
  and a set has the key above the music that stays on screen.
- **Separate theory and aural practice**: each has its own start button and one adaptive
  session, built from the current grade and those beneath it. Theory never contains a
  listening question, and aural is there from the first day. Each has its own
  grade, as the two don't advance together. The first grade a learner chooses starts both, and after that neither moves the
  other. Aural can be at Initial Grade, which has no theory: its session holds
  only its own four skills, and no other grade's session includes them. Only theory results move
  your theory grade automatically, and nothing moves the aural one but you. Theory moves up only once you have tried every theory
  skill the app practises for the grade, and got at least half of the items on each list to learn (terms, signs, ornaments,
  instruments) right when last asked. A move up opens the session's summary, and a
  move down or an offered move comes straight after the score. Extras the exam doesn't ask about are marked, and never
  affect your theory grade.
- **Mock papers** for Grades 1-5, under the Exams tab with the Aural tests, work
  like the online exam instead. Each grade's
  paper follows the exam's blueprint: seven sections in the exam's order and with
  its titles, staff-writing and choice mixed, and a set of one-mark questions on
  one printed extract for music in context. A question with one thing to answer or
  write is worth one mark, so one slip costs little (at Grade 1, with only four keys,
  two or three questions on tonic triads share five marks, so that none is repeated). One with several things to
  write on the staff (a scale, a melody, a chord, bar lines or beams) is worth five,
  shared between them: what the question gave earns nothing, and each thing added
  wrongly costs as much as one put right, so guessing doesn't pay. A section with
  both kinds alternates them, five marks at a time. At Grade 5, half of the chords section is one melody
  with five chords to choose, a mark for each. A topic belongs to one
  section, and is shared with the extract only when a section would otherwise have
  too few to share its one-mark questions out, about three to a topic. No question appears twice, and questions are chosen so that none gives
  away what another asks you to write. There is no piano to help, on the screen or connected, as the exam allows none. The paper is timed to
  the exam's limit (1 hour 30 minutes for Grades 1-3, 2 hours for Grades 4-5)
  with a countdown on every screen, or sat untimed. Move back and forth, change
  any answer, flag questions, and check the overview of answered, blank and
  flagged questions before handing in. Nothing is marked until then. Each
  section is marked as its share of the section's real marks, so the result is
  out of 75 with the exam's bands (Distinction 65-75, Merit 60-64, Pass 50-59,
  Below Pass 0-49); the review shows every answer and explanation, draws what was
  written on the staff with its mistakes marked, and links each lost mark to its lesson. A paper is rebuilt from its seed, so a reload
  carries on with its answers, flags and place, and a past paper can be reviewed
  or sat again. If an app update has changed its questions, a new paper is offered
  instead. Results are kept apart from practice and never change the
  spaced-repetition schedule.
- **Mock papers for Grades 6-8** follow the exam's other form: five questions, 100 marks and
  three hours, with bands of 90, 80 and 66. Three are writing tasks. The other two each
  print two real scores, small ones in one question and orchestral ones in the other. Each part of a
  score's questions is worth two marks, and one-mark questions on the skills the exam tests
  through scores make up the rest, the grade's own first. A writing task earns part marks
  (`src/writing-credit.js`): half by the note and half by the move from chord to chord in four-part writing, by the chord in a harmonised melody
  or a figured bass, and by the bar in anything composed. A mistake never costs more than a
  gap would in a chord task, and places that a plain answer throughout would get wrong are worth more, so that
  the tonic chord everywhere, or a bass with no figures, is not a pass. Nor is a tune of one or two notes. Clear weaknesses of craft, such as a
  hard leap or no performance directions, take a little off, and matters of taste nothing. An
  examiner also marks shape and style, which the app can't, so the review lists points
  for the learner to judge by, and says what cost marks.
- **Experiments inside explainers**: six shared predict, try,
  observe and explain experiments cover frequency and cents, beating, harmonic
  spectra and missing-fundamental pitch, stretched strings,
  following one line of two, and the rules of four-part writing. Each says what depends on the
  listener or the instrument, and what is musical convention. One optional note for each is saved automatically and
  never counts toward spaced-repetition mastery.
- **Aural practice begins as the test does**, with whatever the examiner gives first: the key
  chord, the starting note and two bars counted in. The count is clicks without a pitch, so that
  the starting note stays in the ear. Clapping back a rhythm on its own is counted in too, where the
  exam would have played the whole piece first. Every aural lesson has music to hear, often
  one tune changed in a single way. What would give an answer away, such as the phrase to
  sing at sight, can be heard once the question is answered.
- **Aural music goes at a speed that can be followed**: a real piece keeps its own tempo unless that
  would pack in more notes than an ear can take at one hearing, and then it is slowed. One too short to judge isn't used. Music
  to tap along to lasts at least 16 beats and 10 seconds in every time signature, so there is time
  to find the beat and its length is no clue. A staccato performance shortens the accompaniment as
  well as the tune, or the held chords would cover the gaps.
- **Real music only as far as it goes round**: where few real pieces give one of the answers, such as a
  plagal cadence or a move to the subdominant, more of the questions are composed, whatever the
  answer. No piece comes up often enough to be recognised in place of hearing what was asked.
- **Help with hearing one line**, for the Grade 6-8 tests where two or three parts sound
  and you sing or play one back. Practice can play your line louder or alone. A graded
  hearing always has every line sounding evenly, and the aural test simulation offers no
  help. A right answer given after help earns half credit and never moves a skill up. If
  the skill was due, it comes back by the next day to be tried without help. Progress
  shows how many answers had help.
- **Music sounds on what it is written for**: a passage for a named instrument, an orchestral
  or quartet score, a melody or trio sonata to compose, a famous opening. Four-part passages have an oboe, a clarinet,
  a horn and a bassoon, so that each part can be followed by ear; writing for keyboard
  and questions that ask only about chords keep the piano. An instrument built in a key is heard
  at the written pitch of a passage, which agrees with the stave, and at its real pitch in
  a score or a question on transposing. The aural questions all use the piano, as the exam does.
- **Ear training**: naming intervals (Grades 2-5), kinds of chord (Grades 3, 5, 6 and 7)
  and progressions (Grades 5-6) from sound alone. The exam doesn't ask for these, so they
  are marked as extras. They grow harder by adding answers, then by playing notes downwards
  and together. Within a grade, new exam skills are asked first. Each question offers at least two answers that are easily confused, and the
  notes are written out only after the answer. A wrong answer brings a hint on how that
  choice would sound. "Replay slower" slows notes played in turn, and the lesson plays every interval
  and chord to compare.
- **Interactive explainers** come in four groups, the basics first: notes and rhythm, keys and
  scales, intervals, chords and harmony, and the science of sound. Each opens with a sentence or two
  and something to play, and keeps longer reading below it or folded away. An explainer shows how one idea
  works; the Playground is for making music, playing and practising. "Bars and beats" plays each
  time signature in a short written example that exaggerates its beats: the harmony changes at every bar line, and the only low
  bass note comes on beat 1. The examples share their chords, so 3/8 and 6/8 can be compared. A few bars of real
  music follow where a passage has a clear bass and chords. Lessons link to a page that
  goes with them. After an answer, the lesson opens over the question, with the explainer or
  Playground activity for that skill beside it if one practises or shows what was asked. Closing
  either returns to the feedback. Activities are not offered before an answer.
- **First-run onboarding** (a one-step grade picker) and a per-topic **finish-screen
  breakdown** so a session opens and closes with structure.
- **Progress tab**: your level, a checklist for moving up a grade and how to check it, overall accuracy, streaks, and how many
  skills are secure in each grade and strand. Open a grade or strand to see which they
  are and practise any one of them. "Week by week" charts each grade's accuracy and secure
  skills over 12 weeks. It compares four weeks with the four before rather than single weeks,
  and only with at least 20 answers in each, so that a passing dip isn't called a decline.
- **Practise next**: one list on Home of up to five single skills, theory and aural
  together, ranked by what needs work, what is due and how near it is to your grade in that subject.
- **Learn**: lessons and practice for every topic, with Theory and Aural side by side.
- **Library**: Reference, Explainers and Playground, one tap apart.
- **Playground**: music to play with. Nothing there is marked, and no activity writes to the
  review schedule, results or streak. "Finish the tune" gives six bars of a real melody to end
  and compares the result with the composer's. Its comments say what works and what to try;
  only a bar of the wrong length is called a mistake. "Call and response" plays the opening of a
  real melody to play back by ear, a note longer each round, then shows the notes and the composer.
  "Chords in a key" names any chord played by its numeral, position and figures, lets the learner change
  the last two chords of a phrase to hear each cadence, then plays the endings to tell apart by ear.
  "Find the interval" names an interval at the learner's grade to find on the keys, says what a wrong key
  makes, and shows the answer on a staff, as a key alone can't tell an augmented 4th from a diminished 5th.
  "Sing in tune" shows your pitch against the note as you sing, from one long note through steps and
  short scales to leaps. A note waits until it has been held in tune, so there is nothing to fail,
  and it can be heard again part-way.
  "Mystery piece" gives one real passage a day, the same for everyone, to place in its period with
  as many clues as the player asks for.
- **Reference**: every fact in look-up form (key signatures, clefs, intervals,
  scales & modes, chord types, cadences, figured bass, time signatures, tuplets, a
  large tempo/dynamics/articulation/expression glossary incl. French & German,
  instruments & transposing) - an index of topics in groups, with a search box that filters across
  all of it, for finding things directly, not only via practice. A topic lists its entries
  a line or so each, and a tap opens where the name comes from or how it is used.
  The index opens at your own theory grade. Each entry shows the grade that first asks for it, and choosing a grade
  (`#reference/grade-4.signs`) puts what is new at it first and leaves out what comes
  later. "Each grade at a glance", at the top of the index, sums up what each grade asks for (`#reference/glance-4`).
- **Linkable pages**: hash routing (`#reference/keys`, `#explore/harmonic-series`,
  `#learn/g4-key-signatures`) makes individual pages bookmarkable/shareable and the
  back/forward buttons work - with no server-side routing (fine on GitHub Pages).
- **Grades 1-5** carry full practice drills; **Grades 6-8** carry some of the
  drillable identification items (7th chords, chromatic chords, augmented sixths, secondary
  dominants, V9 to V13), writing chords in four parts, harmonising a melody and composing one at Grade 6, score-reading skills (ornaments, sequences and pedals, directions,
  instrument names in three languages), questions on real scores, each set ending with one the learner judges, and terms. Grades 7 and 8 also have writing over a given harmony, marked only on what the
  task sets, with advice and a list for judging the rest. Learn and the
  grade intros list what each of these grades covers and what it doesn't yet
  (`src/content/exam-coverage.js`).

## Research behind the schedule

- **Practise again on another day, rather than more on the same day.** *Successive relearning* means practising until
  right, then doing so again on later days. Its advantage over learning in a single session was very large (d = 1.52 to 4.19,
  [Rawson et al. 2018](https://doi.org/10.1037/xap0000146), abstract read, which doesn't say how much of that came from
  the extra practice). With Swahili-English word pairs, getting an item
  right more times in the first session gave no lasting benefit once it was relearned weekly
  ([Vaughn et al. 2016](https://doi.org/10.3758/s13421-016-0606-y), abstract read). So a miss is put right on a later day, and
  a weak skill isn't asked twice in a session just for being weak. A missed item on a list gets one second go, since practising
  until right is the first half of the method, and no more than one, since extra right answers that day add nothing lasting. No trial was
  found of a second go against none in a session of the same length, so its benefit is likely, not shown. In simulations, giving one to every
  kind of skill took about 14% of questions and lowered recall, so only lists have them.
- **Expect less of it for rules than for lists.** With a new probability problem each time, which is closer to most questions
  here, one right answer on each of three days still beat three in one day, but only a little (d = 0.28, Rawson et al. 2020, as reported in
  [Dunlosky et al.](https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-successive-relearning-dunlosky-greve-badali-wissman-rawson.pdf)).
- **A review that runs a little late does limited harm.** In a study of over 1,350 people learning facts, a longer gap first
  raised later recall, then gradually lowered it ([Cepeda et al. 2008](https://doi.org/10.1111/j.1467-9280.2008.02209.x),
  abstract read).
- **Practising a skill without getting anywhere is worth noticing.** [Beck and Gong (2013)](https://doi.org/10.1007/978-3-642-39112-5_44)
  call it *wheel-spinning*. Later work describes their test as
  [failing to get three right in a row within ten attempts](https://files.eric.ed.gov/fulltext/ED594575.pdf). That supports looking for it, but
  five misses in seven days is our own choice. In simulations it found every skill answered right one time in five, usually on the fifth or sixth
  day it was asked. It also caught 14 of 96 skills that were slowly improving, where four misses in six caught 34.
- **Recent answers say more about the next one.** [Galyardt and Goldin (2015)](https://jedm.educationaldatamining.org/index.php/JEDM/article/view/100)
  found that models giving recent answers more weight predicted performance in tutoring software better than models counting all past answers equally
  (abstract read). The 0.8 is our own starting point. The score that counts as weak, 0.37, is set so that one slip on a well-known skill doesn't mark
  it and two in a row do. The cost is that the label comes and goes more often: in simulations, about one and a half to two times as often as when every answer counted equally.
- **More falls due than a session holds.** In 15-minute sessions with 331 online learners, adding items too
  fast left them stuck in the lowest box ([Reddy et al. 2016](https://arxiv.org/abs/1602.07032)). This is why known lower-grade
  skills start higher. The four days come from our own simulations, not from a study.
- **Session length matters most.** We simulated learners who practise daily for ten weeks and know 80% of skills well. Easing off new
  work in a backlog cut the known skills over a week late from 54% to 40% at Grade 5 with 20 questions a day, and from 52% to 45% at Grade 3
  with 10. With 5 a day it changed almost nothing (91% at Grade 3). There, four weeks of longer sessions cut 88% late to 62% with 10 and 8%
  with 20. The quickest learners on 10 a day moved up a grade 4 to 17 days later than without easing. About as many moved up within eight weeks.
- **A list needs more places than one skill.** With a place in each session kept for them (7 weeks, 12 simulated learners a row), learners got
  about 1.9 questions on terms in 10 at Grade 3, up from 0.9, and 2.7 in 20 at Grade 5, up from 1.2. Most knew half the list after about four
  weeks, where none had after seven. Known skills over a week late went from 56% to 51% and from 44% to 48%, which is within
  chance. Keeping the places until the whole list was known added fewer terms and made more reviews late (58% and 54%), so they end at half. With 5 questions a day
  a session has one such place, so Grade 5's half of 135 terms takes months. The checklist for moving up shows how far along it is.

None of these studies is of music theory, and most are of adults learning words or facts. The next-day return is a judgement that
fits them, not a figure taken from them. Simulations used to compare schedules show where practice time goes, not how
much anyone learns.

## Marking a melody the learner composed

A composed melody has no one right answer, so its marking keeps two things apart. The task set can be checked: the
bars, more than one note repeated, the instrument's range, and a close in each key asked for. Breaking one of those is an error. Everything else is
taste, such as leaps, the high point and whether the opening comes back, so it is only ever advice, given with a melody that
passes. The praise says that the melody does what was asked, not that it is good, and the learner then judges the rest
from a short list that is not marked or stored.

## Accessibility

- **Full keyboard operability** - every control is a real `<button>`/`<select>`;
  clickable cards are buttons, not divs. Quiz answers also accept number-key shortcuts.
- **Listening questions** - "Hear it" and, where it helps, "Replay slower" are buttons, and answers take the
  number keys. The task is to hear, so there is no silent version of a question: with sound
  off it says it needs sound. Each ear-training lesson links to the theory topic that
  practises the same names from notation, which has text alternatives.
- **ARIA-live announcements** for answer feedback and session changes.
- **Text alternatives for notation** - every rendered staff carries an `aria-label`
  describing it, and notation-bearing prompts set a plain-text `a11yText`.
- **Visible focus** via `:focus-visible`, plus a skip-to-content link.
- **Automated rule sweep** - `test/axe-sweep.dom.test.js` runs axe-core over every
  route, a question of each answer mode, the menus and the explainer modal, for a
  new and a returning learner. A new view or answer mode is swept without a new test.
- **Readable colours** - `e2e/contrast.spec.js` checks in a real browser that text
  reaches 4.5:1 (3:1 when large) in light and dark: every kind of page, and each
  answer mode before and after marking, including the disabled answers that axe
  skips by default. Buttons that cannot be used at the moment are exempt.
- **Reduced motion** - animations/transitions are disabled under
  `prefers-reduced-motion` (and a stored setting).
- **Light / dark theme** - a header toggle cycles light → dark → system; "system"
  follows (and live-updates with) the OS `prefers-color-scheme`. All colours are CSS
  custom-property tokens themed for both modes.
