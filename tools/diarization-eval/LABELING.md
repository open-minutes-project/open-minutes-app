# Labeling the reference excerpts

The speaker-label comparison (#147) scores every candidate against reference
labels for 10-minute excerpts (see `testset.json`). Agents draft those labels
(#152). Hunter then listens to a short sample and corrects it, so the scores
don't rest only on text signals.

Agents can't hear the audio. They label from what the recording's words, the
meeting's records and existing captions say about who is talking. That makes the
drafts good references rather than perfect ones. Hunter's listening pass checks
the boundaries and identities where it matters most.

## Never use a candidate's output

Don't open anything under `runs/` except `runs/cohere/` (the baseline
transcript, which has no speakers). Don't run pyannote, Nemotron, MOSS or any
other candidate to help. A reference built from a candidate's guesses would
score that candidate well for the wrong reason.

## What each kit holds

Build the kits with `omp-eval kit`. Each excerpt then has a folder,
`~/Library/Caches/OpenMinutes/diarization-eval/kit/<excerpt-id>/`, holding:

- `README.md`: the meeting, the window, why it was chosen, the speaker count for
  the whole meeting, and the roles the meeting's other excerpts already use.
- `prefill.txt`: Audacity labels, one per baseline line (the worker's own line
  breaks), as `start<TAB>end<TAB>words`. These have no speakers yet.
- `words.tsv`: every baseline word with its start and end time.
- `caption-hints.txt`: speaker changes from existing captions, when there are
  any. Zoom labels each cue with a speaker (Happy Valley); YouTube marks a new
  speaker with `>>`. Treat these as hints, not truth: Zoom splits the room
  microphone into its own "Speaker N" guesses.
- `audio.wav`: the excerpt itself, for the listening pass.

Every time in the kit is relative to the excerpt's start, as Audacity shows it.

## How to label

1. Read the meeting's record at the link in the kit's `README.md`: the agenda,
   minutes and packet. Note who was present, who presented each item, who moved
   and seconded each motion, how the votes went, and who spoke in public comment
   and in what order.
2. Read `prefill.txt` and `words.tsv` through once and mark every place the
   speaker plausibly changes. Look for:
   - Introductions and hand-offs: "Thank you, Commissioner…", "Director Jung
     will present", "Next we have…", "Go ahead."
   - Questions and answers: a question and its answer are almost always two
     speakers.
   - Procedure: the chair opens items and calls votes; the clerk reads items and
     calls the roll; each vote ("Aye", "Yes") is its own speaker.
   - Public comment: each commenter's name and city, and the chair's thanks
     after each one.
   - `caption-hints.txt` cues and `>>` marks.
   - Long pauses between words in `words.tsv` (over about 1 second), which often
     fall at a change.
3. Split and merge the prefilled labels so each label is one person's turn.
   Start a label at its first word's start time and end it at its last word's
   end time in `words.tsv`. If two people talk at once, use two overlapping
   labels.
4. Put a role in front of every label: `chair:`, `vice-chair:`,
   `commissioner-2:`, `councilor-3:`, `director-5:`, `administrator:`, `clerk:`,
   `staff-1:`, `presenter-2:`, `counsel:`, `commenter-4:`. Use lowercase,
   letters, digits and hyphens only. **Never use names**, even though the
   records have them. Number people of the same kind in the order they first
   speak in the meeting, and **use the same role for the same person in every
   excerpt of a meeting** (the kit's `README.md` lists the roles already used).
   If you can't tell who is talking, use `unknown-1:`, `unknown-2:`, …, which
   still separates voices.
5. Fix the words only where the record shows the baseline is wrong, such as a
   name or a number. Don't rewrite style.
6. Save the result as `tools/diarization-eval/reference/<excerpt-id>.txt`, in
   the same `start<TAB>end<TAB>role: words` form, and run
   `omp-eval labels <excerpt-id>`. It rejects any line without a role.
7. Add one line per uncertain call to
   `tools/diarization-eval/reference/<excerpt-id>.notes.md`: the time, what's
   uncertain, and why you chose what you did. Hunter's listening pass starts
   from these notes.

A worked example from a business meeting, times in seconds from the excerpt's
start:

```text
12.400000	18.950000	chair: Next on the agenda is public comment. Our first speaker is joining us on Zoom.
19.300000	21.100000	clerk: You should be able to unmute now.
21.800000	96.200000	commenter-4: Thank you. I live in Oak Grove, and I'm here about the levy.
96.500000	99.000000	chair: Thank you. Next speaker, please.
```

Expect about 30 to 60 minutes of work per 10-minute excerpt.

## Hunter's listening pass

Once all the drafts are in, run `omp-eval review`. It picks one clip of about 2½
minutes per excerpt, the stretch with the most speaker changes, for about 15
minutes in all. It also writes `reference/review/clips.json`. The clips are in
`~/Library/Caches/OpenMinutes/diarization-eval/review/` with a `README.md`
listing them.

For each clip:

1. Open `<clip>.wav` in Audacity, then use File > Import > Labels… to load
   `<clip>.txt`, which holds the agents' labels.
2. Listen. Drag each boundary to where the voice actually changes, fix any wrong
   role or merge two people who are really one, and fix a word only if it's
   clearly wrong.
3. Use File > Export > Export Labels… to save to
   `tools/diarization-eval/reference/review/<clip>.txt`.

`omp-eval labels` and `omp-eval score` replace the agents' labels inside each
reviewed clip with Hunter's version. Commit the corrected files. The comparison
(#157) then reports how much the listening pass changed (a DER of the draft
against the corrected clip), which shows how far the agent-only labels can be
trusted elsewhere.
