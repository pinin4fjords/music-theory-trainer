% SPDX-FileCopyrightText: 2026 Jonathan Manning
% SPDX-License-Identifier: GPL-3.0-or-later
\version "2.24.0"

% Logs a score as it is printed: each staff's name, clef, key and transposition,
% and each note as written, with its spelling and note value. score_extracts.py reads it.

#(define score-port #f)
#(define staff-ids (make-hash-table))
#(define (id-of ctx)
   (or (hashq-ref staff-ids ctx)
       (let ((n (1+ (hash-count (const #t) staff-ids)))) (hashq-set! staff-ids ctx n) n)))
#(define (frac m) (ly:format "~a/~a" (ly:moment-main-numerator m) (ly:moment-main-denominator m)))
#(define (plain s) (string-map (lambda (c) (if (memv c '(#\tab #\newline)) #\space c)) s))
#(define (words x) (cond ((string? x) (plain x)) ((markup? x) (plain (markup->string x))) (else "")))
#(define (log-row ctx . fields)
   (if (not score-port)
       (set! score-port (open-file (string-append (ly:parser-output-name) ".score") "w")))
   (let ((now (ly:context-current-moment ctx)) (staff (ly:context-find ctx 'Staff)))
     (display (string-join
               (append (list (frac now) (if (zero? (ly:moment-grace-numerator now)) "-" "grace")
                             (number->string (if staff (id-of staff) 0)) (number->string (id-of ctx)))
                       (map (lambda (x) (if (string? x) x (ly:format "~a" x))) fields)) "\t") score-port)
     (newline score-port)))
#(define (written p) (ly:format "~a ~a ~a" (ly:pitch-notename p) (ly:pitch-alteration p) (ly:pitch-octave p)))
#(define (value d)
   (if (ly:duration? d) (ly:format "~a ~a ~a" (ly:duration-log d) (ly:duration-dot-count d) (ly:duration-scale d)) ""))
#(define (scripts ev)
   (string-join (map (lambda (a) (ly:format "~a" (ly:event-property a 'articulation-type)))
     (filter (lambda (a) (memq 'articulation-event (ly:event-property a 'class))) (ly:event-property ev 'articulations '()))) " "))

#(define (score-voice context)
   (make-engraver
    (listeners
     ((note-event engraver ev)
      (let ((p (ly:event-property ev 'pitch #f)))
        (if (ly:pitch? p) (log-row context "note" (written p) (value (ly:event-property ev 'duration)) (scripts ev)))))
     ((rest-event engraver ev) (log-row context "rest" (value (ly:event-property ev 'duration))))
     ((skip-event engraver ev) (log-row context "skip" (value (ly:event-property ev 'duration))))
     ((multi-measure-rest-event engraver ev) (log-row context "bar-rest" (value (ly:event-property ev 'duration))))
     ((tie-event engraver ev) (log-row context "tie"))
     ((articulation-event engraver ev) (log-row context "script" (ly:event-property ev 'articulation-type "")))
     ((tremolo-event engraver ev) (log-row context "tremolo"))
     ((slur-event engraver ev) (log-row context "slur" (ly:event-property ev 'span-direction)))
     ((absolute-dynamic-event engraver ev) (log-row context "dynamic" (words (ly:event-property ev 'text))))
     ((crescendo-event engraver ev) (log-row context "cresc" (ly:event-property ev 'span-direction)))
     ((decrescendo-event engraver ev) (log-row context "dim" (ly:event-property ev 'span-direction)))
     ((text-script-event engraver ev) (log-row context "text" (words (ly:event-property ev 'text))))
     ((multi-measure-text-event engraver ev) (log-row context "text" (words (ly:event-property ev 'text)))))))

#(define (score-staff context)
   (let ((last '()))
     (define (changed name now)
       (if (not (equal? now (assoc-ref last name)))
           (begin (set! last (assoc-set! last name now)) (log-row context name now))))
     (define (look)
       (changed "clef" (ly:format "~a ~a ~a" (ly:context-property context 'clefGlyph "") (ly:context-property context 'clefPosition 0) (ly:context-property context 'clefTransposition 0)))
       (changed "key" (ly:format "~a" (apply + 0 (map (lambda (a) (if (number? (cdr a)) (* 2 (cdr a)) 0)) (ly:context-property context 'keyAlterations '())))))
       (let ((t (ly:context-property context 'instrumentTransposition #f)))
         (changed "transposition" (if (ly:pitch? t) (written t) "0 0 0")))
       (let ((g (ly:context-property-where-defined context 'instrumentName)))
         (changed "name" (words (ly:context-property context 'instrumentName ""))))
       (let ((p (ly:context-parent context)))
         (changed "group" (if p (words (ly:context-property p 'instrumentName "")) ""))))
     (make-engraver ((process-music engraver) (look)))))

#(define (score-bars context)
   (let ((last #f))
     (make-engraver
      ((initialize engraver) (log-row context "score"))
      ((process-music engraver)
       (let ((bar (list (ly:context-property context 'currentBarNumber) (ly:context-property context 'timeSignatureFraction #f))))
         (if (not (equal? bar last))
             (begin (set! last bar)
                    (log-row context "bar" (car bar) (frac (ly:context-property context 'measurePosition))
                             (if (cadr bar) (format #f "~a/~a" (car (cadr bar)) (cdr (cadr bar))) "") (frac (ly:context-property context 'measureLength)))))))
      (listeners
       ((volta-span-event engraver ev) (log-row context "volta"))
       ((tempo-change-event engraver ev)
        (log-row context "tempo" (words (ly:event-property ev 'text ""))
                 (ly:event-property ev 'metronome-count "")))))))

\layout {
  \context { \Voice \consists #score-voice }
  \context { \Staff \consists #score-staff }
  \context { \Score \consists #score-bars }
}
