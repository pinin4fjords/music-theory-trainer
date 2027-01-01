<div align="center">

<img src="icons/icon.svg" width="72" alt="">

# Motif

**A few minutes of music theory a day, from Grade 1 to Grade 8.**

### [Open Motif](https://motiftheory.app/)

Free, with no account and nothing to install. Works on phones, tablets and computers.

An unofficial personal project, not affiliated with any exam board. [It may contain mistakes](#good-to-know).

Made by Jonathan Manning, with heartfelt thanks to everyone whose music, software and research made it possible. [Meet them in the credits](https://motiftheory.app/#credits).

<img src="docs/images/home.png" width="800" alt="Motif's home page, with buttons to practise theory or aural in a session of about five minutes, and a list of skills to practise next.">

</div>

I'm an adult piano learner and a scientist by training, not an expert in music theory or web
technology. I built Motif because I was finding music theory frustrating to learn. Being told that
an ascending melodic minor scale has a raised 6th and 7th just irritates me if I don't know why! So
Motif adapts to the gaps in what you know, a bit like some language learning apps, and tries to
explain the reasons behind the rules. I used AI as a tool to help build it, but the direction and design
are my own. [More about why and how I made it](https://motiftheory.app/#about).

## How it works

Pick your grade and press **Practise theory**. Motif chooses ten questions, spends more time
on what you find hard, and brings each skill back for review. It explains *why*
music works the way it does, as well as what to remember.

## What you can do

### Learn from your mistakes

A wrong answer gets a hint about what went wrong, then another try. You can listen to the
music in a question, and many questions ask you to write on the staff yourself.

<img src="docs/images/feedback.png" width="700" alt="A question asking which key a melody is in. C sharp minor is marked wrong, with a hint that the melody has an E sharp and that key does not.">

### Read real music

Many printed extracts are from real pieces. Play them, slow them down, and answer
questions on what you see. After a listening question on a real piece, you can open its score.

<img src="docs/images/real-music.png" width="700" alt="A printed melody from a real piece, with four sharps, slurs and dynamics, beside a numbered set of five questions about it.">

### Find out why

Interactive explainers let you play with the ideas behind the rules: the circle of fifths,
why minor has three forms, why pianos are slightly out of tune, and more. In the Playground you
can finish a real tune yourself and compare your ending with the composer's.

<img src="docs/images/circle-of-fifths.png" width="700" alt="The circle of fifths with D selected, showing D major's two sharps, its relative minor and its scale on a staff.">

### Train your ear

Aural practice covers listening, singing and clapping, from Initial Grade to Grade 8. It has
its own grade, separate from your theory one. Every
lesson has music to hear, and practice questions begin with the same lead-in as the exam. The
app can listen through your microphone and tell you how you did. Extra ear training, from
Grade 2 to Grade 7, teaches you to name intervals, chords and progressions by sound alone. If
pitching a note is the hard part, "Sing in tune" in the Playground shows your voice moving
toward it as you sing.

### Try a mock paper

Sit a full paper for any grade, timed or untimed. Afterwards, go over every answer, with
a link to the right lesson for each mark you lost.

<img src="docs/images/mock-paper.png" width="700" alt="The first question of a timed Grade 3 mock paper, which asks for notes in 9/8 to be beamed correctly.">

### See how far you've come

Progress shows which skills are secure, which you are still learning and what to do next. Charts for
each grade show how your accuracy and secure skills change from week to week.

<img src="docs/images/progress.png" width="700" alt="The Progress page, with accuracy, a practice streak, and a bar for each grade showing how many skills are secure.">

## Getting started

1. [Open Motif](https://motiftheory.app/) and choose your grade.
   If you're not sure, the short level check in Settings suggests one.
2. New to a grade? Start with **what's new** on the home page, which teaches it in small steps.
3. Come back for a few minutes each day.

<img src="docs/images/home-phone.png" width="240" align="right" alt="Motif's home page on a phone.">

**Put it on your home screen.** Use your browser's "Add to Home Screen" option to open Motif
like an app. After your first visit it also works offline. If it seems out of date, **Your data** shows
which version you have and has a button to refresh it.

**Use a piano.** The round button at the bottom of the screen opens a piano you can play at any time.
Drag the small keyboard above the keys to move along it without playing anything.
When a question asks you to write notes, tapping a key writes them. It is put away in exams and the level
check, and in aural questions until you answer.
In browsers that support it, you can also connect a MIDI keyboard in Settings.
Play your answers on it, tap rhythms, find intervals, or see what you play named and written down in the Playground.

## Good to know

**Which grades are covered?** Every grade has mock papers. Grades 1 to 5 are the most complete.
Grades 6 to 8 cover much of what can be asked as short questions, such as naming chords,
working out ornaments and recognising a sequence or a pedal point. Grade 6 also has writing
chords in four parts for voices or keyboard, harmonising a melody, with named chords or a figured bass, and composing a melody. Grade 7 adds figuring a bass, decorating a
passage and writing a solo over a piano part, and Grade 8 a trio sonata, a keyboard piece in one of several styles and a longer melody. All three have
questions on real scores. Learn lists what each of those grades covers and what it doesn't yet.

**Where is my progress kept?** In your browser, on your device. There is no Motif server or
account. To keep a copy or use several devices, open **Your data**, where you can back up to a
file or sync through your own GitHub account.

**Which browsers work?** Current Chrome, Edge and Firefox, and Safari 15 or later.

**Can I rely on it for an exam?** Please don't. This is a personal project I built to help
my own revision, shared as-is with **no warranty**. It isn't affiliated with or endorsed by any
exam board, and it may contain mistakes. Use it alongside the official syllabus and
published study materials, at your own risk.

<br clear="both">

## Spotted a mistake, or have an idea?

[Open an issue](https://github.com/pinin4fjords/music-theory-trainer/issues/new/choose). Wrong
or confusing questions are the most useful thing to hear about.

## For developers

Motif is plain JavaScript with no build step. Run `npm start` to serve it locally, and see
the [developer docs](docs/README.md) and [contributing guide](CONTRIBUTING.md).

## Credits and licence

Motif is built on other people's generosity:

- **Real music** from the volunteers of [OpenScore Lieder](https://github.com/OpenScore/Lieder),
  [OpenScore String Quartets](https://github.com/OpenScore/StringQuartets) and the
  [Mutopia Project](https://www.mutopiaproject.org/)
- **Harmonic analyses** from [When in Rome](https://github.com/MarkGotham/When-in-Rome) by Mark Gotham
  and contributors, including [Néstor Nápoles López's](https://github.com/napulen/haydn_op20_harm) of Haydn's Op. 20
- **Notation** drawn by [VexFlow](https://github.com/vexflow/vexflow) in Steinberg's
  [Bravura](https://github.com/steinbergmedia/bravura) and Academico fonts
- **Sound** from Alexander Holm's Salamander Grand Piano and Frank Wen's Fluid (R3) SoundFont, played by
  [WebAudioFont](https://github.com/surikov/webaudiofont)

The app's [Credits page](https://motiftheory.app/#credits) also covers the research behind it,
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) has every licence, version and tool, and the
[fact check](FACT-CHECK.md) lists the sources for musical and historical claims.

Copyright (C) 2026 Jonathan Manning. Motif is free software: you can redistribute it and/or
modify it under the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later version. It comes
with no warranty. See [LICENSE](LICENSE) for the full terms.

Each source file names its licence at the top. Bundled components keep their own licences,
and the harmony data adapted from When in Rome
(`src/content/aural/excerpts-analysed.js`) is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
