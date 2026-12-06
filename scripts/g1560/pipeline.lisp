;; The 1560 Geneva transcription, as a program that evolves.
;; Run: .cache/venv/bin/python scripts/g1560/engine.py scripts/g1560/pipeline.lisp

(define readers '("plain" "binarized"))

;; Genesis 1-5 is already transcribed: leaves 7-9 train the genome, leaves 10-11 judge it.
(define train '(7 8 9))
(define holdout '(10 11))

;; Start from nothing, or from whatever the last run evolved.
(define genome '())
(load "evolved.lisp")

(define genome (evolve readers train holdout 12 genome))
(save-genome genome "evolved.lisp")

;; Where we left off: Genesis 6 onward (leaves 12-13). Staged for review, never served directly.
(transcribe readers 'gn '(12 13) '(6 7 8 9) genome)
