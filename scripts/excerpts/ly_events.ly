% SPDX-FileCopyrightText: 2026 Jonathan Manning
% SPDX-License-Identifier: GPL-3.0-or-later
\version "2.24.0"

#(define events-port #f)
#(define context-ids (make-hash-table))
#(define next-context-id 0)
#(define score-count 0)

#(define (context-number ctx)
   (or (hashq-ref context-ids ctx)
       (begin
         (set! next-context-id (1+ next-context-id))
         (hashq-set! context-ids ctx next-context-id)
         next-context-id)))

#(define (moment->string m)
   (ly:format "~a/~a" (ly:moment-main-numerator m) (ly:moment-main-denominator m)))

#(define (grace? m) (not (zero? (ly:moment-grace-numerator m))))

#(define (ensure-port)
   (if (not events-port)
       (set! events-port (open-file (string-append (ly:parser-output-name) ".events") "w"))))

#(define (emit ctx . fields)
   (ensure-port)
   (let ((now (ly:context-current-moment ctx)))
     ; A score can begin with a grace note, before its first moment.
     (if (or (not (grace? now)) (equal? (car fields) "score"))
         (begin
           (display
            (string-join
             (append (list (moment->string now)
                           (number->string (context-number (ly:context-find ctx 'Staff)))
                           (number->string (context-number ctx)))
                     (map (lambda (x) (if (string? x) x (ly:format "~a" x))) fields))
             "\t")
            events-port)
           (newline events-port)))))

#(define (text-of x)
   (cond ((string? x) x)
         ((markup? x) (markup->string x))
         (else "")))

#(define (clean s) (string-map (lambda (c) (if (memv c '(#\tab #\newline)) #\space c)) s))

#(define (articulation-types ev)
   (filter-map (lambda (a)
                 (and (memq 'articulation-event (ly:event-property a 'class))
                      (ly:event-property a 'articulation-type #f)))
               (ly:event-property ev 'articulations '())))

#(define (dump-voice context)
   (make-engraver
    (listeners
     ((note-event engraver ev)
      (let ((p (ly:event-property ev 'pitch #f)))
        (if (ly:pitch? p)
            (begin
              (emit context "note" (+ 60 (ly:pitch-semitones p))
                    (moment->string (ly:duration-length (ly:event-property ev 'duration))))
              (for-each (lambda (t) (emit context "script" t)) (articulation-types ev))))))
     ((articulation-event engraver ev)
      (let ((t (ly:event-property ev 'articulation-type #f)))
        (if t (emit context "script" t))))
     ((slur-event engraver ev)
      (emit context "slur" (ly:event-property ev 'span-direction)))
     ((tie-event engraver ev)
      (emit context "tie"))
     ((absolute-dynamic-event engraver ev)
      (emit context "dynamic" (clean (text-of (ly:event-property ev 'text)))))
     ((crescendo-event engraver ev)
      (emit context "cresc" (ly:event-property ev 'span-direction)))
     ((decrescendo-event engraver ev)
      (emit context "decresc" (ly:event-property ev 'span-direction)))
     ((text-script-event engraver ev)
      (emit context "text" (clean (text-of (ly:event-property ev 'text)))))
     ((multi-measure-text-event engraver ev)
      (emit context "text" (clean (text-of (ly:event-property ev 'text))))))))

#(define (key-sharps alterations)
   (apply + (map (lambda (a) (cond ((> (cdr a) 0) 1) ((< (cdr a) 0) -1) (else 0)))
                 (filter (lambda (a) (number? (cdr a))) alterations))))

#(define (dump-staff context)
   (let ((last-key #f))
     (make-engraver
      ; Numbers the staves from the top, whichever of them plays first.
      ((initialize engraver) (context-number context))
      ((process-music engraver)
       (let ((k (key-sharps (ly:context-property context 'keyAlterations '()))))
         (if (not (equal? k last-key))
             (begin (set! last-key k) (emit context "key" k))))))))

#(define (dump-score context)
   (let ((last #f))
     (make-engraver
      ((initialize engraver)
       (set! score-count (1+ score-count))
       (emit context "score" score-count))
      ((process-music engraver)
       (let* ((ts (ly:context-property context 'timeSignatureFraction #f))
              (pos (ly:context-property context 'measurePosition))
              (len (ly:context-property context 'measureLength))
              (bar (ly:context-property context 'currentBarNumber))
              (state (list (if ts (format #f "~a/~a" (car ts) (cdr ts)) "")
                           (moment->string len))))
         (if (or (not (equal? state last)) (zero? (ly:moment-main-numerator pos)))
             (begin
               (set! last state)
               (emit context "bar" bar (moment->string pos) (car state) (cadr state)))))
       (for-each
        (lambda (command)
          (cond ((memq command '(start-repeat end-repeat))
                 (emit context "repeat" command))
                ((and (pair? command) (eq? (car command) 'volta) (pair? (cdr command)))
                 (emit context "volta" (if (cadr command) "start" "stop")))))
        (ly:context-property context 'repeatCommands '())))
      (listeners
       ((volta-span-event engraver ev)
        (emit context "volta" (if (eqv? (ly:event-property ev 'span-direction) START) "start" "stop")))
       ((ad-hoc-mark-event engraver ev)
        (emit context "mark" (clean (text-of (ly:event-property ev 'text)))))
       ((text-mark-event engraver ev)
        (emit context "mark" (clean (text-of (ly:event-property ev 'text)))))
       ((tempo-change-event engraver ev)
        (let ((count (ly:event-property ev 'metronome-count #f))
              (unit (ly:event-property ev 'tempo-unit #f)))
          (emit context "tempo"
                (clean (text-of (ly:event-property ev 'text "")))
                (if (and (number? count) unit)
                    (ly:format "~a" (* 1.0 count 4 (ly:moment-main (ly:duration-length unit))))
                    ""))))))))

\layout {
  \context { \Score \consists #dump-score }
  \context { \Staff \consists #dump-staff }
  \context { \Voice \consists #dump-voice }
}

#(define header-count 0)
#(define (emit-header score)
   (ensure-port)
   (set! header-count (1+ header-count))
   (let* ((hdr (ly:score-header score))
          (piece (and (module? hdr) (module-variable hdr 'piece))))
     (display (string-append "0/1\t0\t0\theader\t" (number->string header-count) "\t"
                             (clean (text-of (if piece (variable-ref piece) ""))) "\n")
              events-port)))
% A score with only a \midi block is never engraved, so it has no rows to head.
#(define (printed? score)
   (let ((defs (ly:score-output-defs score)))
     (or (null? defs)
         (any (lambda (def) (not (eq? (ly:output-def-lookup def 'output-def-kind) 'midi))) defs))))
#(define (heads-first handler)
   (lambda args
     (let ((score (last args)))
       (if (and (ly:score? score) (printed? score)) (emit-header score)))
     (apply handler args)))
toplevel-score-handler = #(heads-first toplevel-score-handler)
book-score-handler = #(heads-first book-score-handler)
bookpart-score-handler = #(heads-first bookpart-score-handler)
