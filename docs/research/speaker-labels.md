# Speaker labels for machine transcripts

<!-- cspell:ignore MOSS VibeVoice -->

Research for
[#147](https://github.com/open-minutes-project/open-minutes-app/issues/147) and
[#157](https://github.com/open-minutes-project/open-minutes-app/issues/157).
Measurements were collected December 18–19, 2026, on the transcription worker
Mac. This report summarizes the scored runs in
[`summary.json`](../../tools/diarization-eval/results/summary.json), already
merged in
[#170](https://github.com/open-minutes-project/open-minutes-app/pull/170). It
does not rerun the models.

## Summary

- Keep Cohere Transcribe 2 for words and use **pyannote Community-1 without a
  speaker-count hint** for anonymous speakers. It scored 8.7% diarization error
  rate (DER), against 25.4% for Nemotron on this test set. All five
  whole-meeting speaker counts were within two of the estimated count.
- Pyannote shared speaker IDs between roles in three of the four meetings with
  labeled excerpts. Short turns, particularly roll-call votes and motions, may
  be attributed to the wrong voice. Check votes against the minutes.
- Adding pyannote raises estimated processing time from 44 to 142 seconds per
  audio hour, or 3.25 times the Cohere-only time. The approved target for the
  full pipeline is at most three minutes per audio hour (RTF ≤ 0.05).
- Nemotron's hard cap of eight speakers disqualifies it for every whole
  recording in this test. No separate small-body path is justified by these
  data. MOSS and VibeVoice were not run.
- The selected design is already in [ADR 0017](../adr/0017-speaker-labels.md)
  and implemented by
  [#177](https://github.com/open-minutes-project/open-minutes-app/pull/177).

## Setup and reference quality

The machine was an Apple M5 Pro with 48 GiB unified memory, macOS 27.3. The
Cohere baseline used Python 3.14.11 on Apple Silicon, MLX, the 8-bit model,
English verbatim transcription, word timestamps, and 10-minute chunks. Each
diarizer processed the whole 16 kHz mono recording once. The merge assigned each
Cohere word to the speaker with the greatest overlapping turn, retaining the
previous speaker in a gap. Line breaks follow speaker changes.

| Model                  | Repository and revision                                                                |
| ---------------------- | -------------------------------------------------------------------------------------- |
| Cohere Transcribe 2    | `mlx-community/cohere-transcribe-2.0-8bit`, `062c60e1cbad7fdb2591235b569fb8ba6b709f8b` |
| pyannote Community-1   | `pyannote/speaker-diarization-community-1`, `3533c8cf8e369892e6b79ff1bf80f7b0286a54ee` |
| Nemotron 3 Diarization | `mlx-community/Nemotron-3-Diarization`, `59ed2dbf` (recorded short revision)           |

Pyannote used MPS, `pyannote.audio` 4.2.0 and PyTorch 2.16.0. The in-memory
waveform worked around the Mac's torchcodec loading error. Nemotron ran via
mlx-audio 0.6.12. Neither test changed the installed worker. No worker job
overlapped the scored timings. The contaminated first pyannote trial in
[#159](https://github.com/open-minutes-project/open-minutes-app/issues/159) is
excluded.

The [test set](../../tools/diarization-eval/testset.json) contains five
meetings, 470.8 minutes in total, with mixed remote and in-room voices. C4 Metro
replaced the Planning Commission because the latter had no recordings available.

The six planned excerpts became five (50 minutes, 338 reference turns). Happy
Valley's excerpt was dropped because overlapping speech made it an unreliable
reference. Its full recording still contributes timing and estimated speaker
count. The reference labels were drafted from Cohere words and times, minutes,
packets and caption hints without looking at candidate outputs. Hunter listened
to five clips totaling 11 minutes 52 seconds (98 turns), and
[#167](https://github.com/open-minutes-project/open-minutes-app/pull/167)
records a correction assigning three school board lines to the chair. The
committed reference turns and reviewed clips agree on roles and boundaries to
within 1 ms when the reference is cropped to the clip. Outside those clips, the
labels include uncertain attributions. Because the drafts began with Cohere's
words, the labels cannot independently establish transcription accuracy.

DER uses a ±0.25-second collar and scores overlap. It includes missed speech,
false alarms and speaker confusion, weighted by scored reference speech time.
Word error rate (WER) uses Whisper's English normalizer. The speaker-aware
metric cpWER measures word errors after matching speakers, and tcpWER
additionally constrains the matching by time (5-second collar). Corpus word
errors are weighted by reference word count. The count check compares distinct
IDs across the full recording to estimated counts from records and text, not
verified counts of every voice. The consistency check uses each role's principal
ID in its labeled excerpts, requires at least one second of shared speech, and
fails if an ID has multiple principal roles or the principal ID changes across
excerpts of a meeting.

## Results against the original bars

✓ means the harness passed the original check, ✗ means it failed and – means the
check does not apply. The memory check uses a process footprint estimate.

| System                 | DER     | WER    | cpWER   | tcpWER  | Count miss | Consistent | Pipeline RTF | Peak footprint |
| ---------------------- | ------- | ------ | ------- | ------- | ---------- | ---------- | ------------ | -------------- |
| `cohere`               | –       | 0.2% ✓ | –       | –       | –          | –          | 0.0121 ✓     | 13.6 GiB ✓     |
| `cohere+pyannote`      | 8.7% ✓  | 0.2% ✓ | 4.3% ✓  | 5.1% ✓  | 2 ✓        | no ✗       | 0.0393 ✗     | 13.6 GiB ✓     |
| `cohere+pyannote-hint` | 8.7% ✓  | 0.2% ✓ | 4.3% ✓  | 5.1% ✓  | 2 ✓        | no ✗       | 0.0391 ✗     | 13.6 GiB ✓     |
| `cohere+nemotron`      | 25.4% ✗ | 0.2% ✓ | 34.9% ✗ | 36.6% ✗ | 12 ✗       | no ✗       | 0.0129 ✓     | 13.6 GiB ✓     |

The original bars were DER under 15%, cpWER and tcpWER each within five
percentage points of plain WER, WER no more than one point worse than the
baseline, speaker count off by no more than two, one distinct ID per person,
pipeline RTF no more than 25% above the baseline, and at least 4 GB of memory
headroom. The count column is the worst absolute count error over the five
meetings. RTF is processing time divided by audio duration.

Plain WER is 17 errors across 7,504 reference words (0.23%) for every combined
path because they all reuse the same Cohere words. The references were drafted
from Cohere's transcript, so this low figure is not an independent estimate of
speech recognition accuracy. Pyannote's cpWER and tcpWER exceed plain WER by
4.04 and 4.88 percentage points respectively, both within the original bar.

The standalone diarizers have the same DER, count and consistency scores as
their combined paths, but have no word-based scores. The table below shows the
cost of each diarizer alone.

| Diarizer        | RTF    | Peak footprint |
| --------------- | ------ | -------------- |
| Pyannote        | 0.0272 | 5.8 GiB        |
| Pyannote + hint | 0.0270 | 5.8 GiB        |
| Nemotron        | 0.0008 | 2.8 GiB        |

MOSS-Transcribe-Diarize was skipped at Hunter's direction
([#155](https://github.com/open-minutes-project/open-minutes-app/issues/155)).
VibeVoice-ASR required at least 64 GiB under the test plan, so the team skipped
it on the 48 GiB Mac
([#156](https://github.com/open-minutes-project/open-minutes-app/issues/156)).
Neither has measured accuracy, throughput or memory results.

## Whole-meeting counts and cost

| Meeting (2026)                   | Audio (min) | Expected | Pyannote | Nemotron | Cohere (s) | Pyannote (s) | Nemotron (s) |
| -------------------------------- | ----------- | -------- | -------- | -------- | ---------- | ------------ | ------------ |
| Clackamas BCC, Dec. 10           | 64.9        | 14       | 13       | 8        | 46.7       | 114.5        | 6.1          |
| Clackamas policy, Dec. 1         | 75.5        | 13       | 11       | 8        | 54.1       | 121.5        | 3.2          |
| C4 Metro, Nov. 18                | 88.6        | 12       | 13       | 8        | 66.0       | 144.1        | 3.8          |
| Happy Valley, Nov. 17            | 115.9       | 16       | 15       | 8        | 81.8       | 187.3        | 4.6          |
| North Clackamas schools, Nov. 19 | 126.0       | 20       | 20       | 8        | 93.3       | 202.1        | 4.9          |

Cohere alone took 43.6 seconds per audio hour. Adding pyannote brings the
estimate to 141.7 seconds per hour, an extra 98.1 seconds. The
[merge step](../../tools/diarization-eval/src/omp_eval/run.py) adds the wall
times of the two separate runs and takes the larger process footprint. It
excludes the time to merge words and turns. The
[harness](../../tools/diarization-eval/src/omp_eval/report.py) subtracts that
13.6 GiB peak from 48 GiB of installed memory and checks for at least 4 GB (4
billion bytes) left over. Other processes and both models resident together
could reduce actual free memory. Measure that during a worker job.

The hinted run set the maximum speaker count to the estimate plus two. Both
variants produced the same five speaker counts and identical scores and role
mappings on the labeled excerpts. The timing difference was less than a second
per audio hour. A count hint would require estimating the number of speakers in
advance without a demonstrated gain in accuracy.

## Quality by excerpt

| Excerpt (recording time)     | Pyannote DER | Pyannote cpWER | Pyannote tcpWER | Nemotron DER | Nemotron cpWER | Nemotron tcpWER |
| ---------------------------- | ------------ | -------------- | --------------- | ------------ | -------------- | --------------- |
| Public comment (13:00–23:00) | 15.3%        | 0.3%           | 2.9%            | 31.5%        | 55.3%          | 57.9%           |
| Roll call (23:30–33:30)      | 10.3%        | 13.5%          | 14.7%           | 6.1%         | 7.7%           | 8.1%            |
| Policy (50:00–1:00:00)       | 3.9%         | 3.8%           | 3.9%            | 21.4%        | 28.5%          | 28.7%           |
| C4 Metro (1:02:30–1:12:30)   | 6.9%         | 2.3%           | 2.6%            | 20.1%        | 8.2%           | 10.0%           |
| School board (28:00–38:00)   | 6.4%         | 2.5%           | 2.7%            | 47.6%        | 72.6%          | 76.3%           |

Most of pyannote's 8.7% DER came from missed speech (7.3 percentage points).
False alarms added 0.4 points and speaker confusion 1.1 points, rounded. Public
comment had the highest DER at 15.3%, almost entirely missed speech. Speaker
confusion accounted for just 0.02% of reference speech in that excerpt.

**Roll call accounted for 179 of the 320 cpWER errors (56%)** despite containing
only 1,326 of the 7,504 reference words (18%). Plain WER counted just one error
there. The 10.3% DER for roll call hides how much a brief change of speaker can
matter to a reader trying to follow a vote.

All times below are relative to the start of each recording.

- Dec. 10 BCC, 13:00–23:00: Nemotron assigns two commenters the same ID, and
  that ID also belongs to two commissioners in the later excerpt. Pyannote keeps
  the three commenters separate.
- Dec. 10 BCC, 23:30–33:30: pyannote shares one principal ID between the clerk
  and two commissioners, and another between two commissioners. The reference
  notes include a particularly tight motion/second at about 29:54–29:56 (see
  [vote notes](../../tools/diarization-eval/reference/bcc-votes.notes.md)).
  One-word votes may be merged with the preceding voice. Nemotron has lower DER
  and cpWER in this window, but very poor performance in public comment. This is
  not evidence that Nemotron is safe for labeling votes.
- Dec. 1 policy session, 50:00–1:00:00: the long presentation turns separate
  well, but counsel and staff-3 share a principal ID. The latter's response at
  approximately 59:48 is itself an uncertain reference attribution (see
  [policy notes](../../tools/diarization-eval/reference/policy-presentation.notes.md)).
- Nov. 18 C4 Metro, 1:02:30–1:12:30: pyannote distinguishes the transit member
  and Metro councilor, whom Nemotron merges.
- Nov. 19 school board, 28:00–38:00: pyannote shares a principal ID for staff-1
  and a brief unknown speaker, whose remark at about 37:17–37:23 is uncertain
  even in the
  [reference notes](../../tools/diarization-eval/reference/school-board-reports.notes.md).

No principal role changed IDs between the two BCC excerpts, but some IDs were
shared. The other scored meetings have only one excerpt each, so the lack of
cross-excerpt splits does not prove a voice keeps its ID throughout the whole
recording. Speaker consistency remains a failed bar, and it must not be treated
as an identity guarantee.

Nemotron found eight IDs in every meeting despite expected counts of 12–20.
Those scores show what happens beyond the cap. There are no within-cap whole
meetings in this data set, so a separate cheap path for small bodies cannot be
recommended without new tests and a reliable way to know that a recording will
never exceed the cap.

## Recommendation and revised bars

Keep Community-1 without a count hint alongside Cohere for anonymous navigation.
Preserve the original accuracy targets. The shared IDs rule out relying on these
labels to identify a speaker or attribute a vote. Before attempting named
speakers
([#179](https://github.com/open-minutes-project/open-minutes-app/issues/179)),
add independently annotated votes and test whether a joint model such as MOSS
can separate the shortest turns.

The original 25% allowance gives a diarizer just 10.9 seconds per audio hour on
top of Cohere's 43.6 seconds. For a background queue, the time to process an
hour of new recordings matters more than the ratio to a fast baseline. The
approved target of **RTF ≤ 0.05** replaces the 25% allowance. It gives the full
pipeline up to three minutes per audio hour. All five estimated times fit, even
the slowest per audio hour (Clackamas BCC, RTF 0.0414 or 149 seconds). That
leaves about 31 seconds per audio hour for overhead on that recording. Verify
the full pipeline on real worker jobs before claiming it meets the target. Check
free memory on the smallest supported Mac and revisit throughput if a backlog
develops.

## Follow-up: checking short remarks by voice

Added December 27, 2026 for
[#215](https://github.com/open-minutes-project/open-minutes-app/issues/215). It
supersedes the advice above to try a joint model for votes.

Pyannote's turns start and end at the right moments around a vote. The mistake
comes after, when it decides whose voice a half-second "Aye" is from a 10-second
window. Compared on its own with each person's longer turns, using the same
voice model, the same "Aye" usually matches the right person. The worker now
does that for every remark of two seconds or less, compares all votes cast after
the same called name together, and leaves a vote or second without a speaker
when no match is clear (`tools/transcribe-worker`, `recheck.py`).

| Excerpt        | cpWER before | cpWER after |
| -------------- | ------------ | ----------- |
| Public comment | 0.3%         | 0.3%        |
| Roll call      | 13.5%        | 8.4%        |
| Policy session | 3.8%         | 3.0%        |
| C4 Metro       | 2.3%         | 1.9%        |
| School board   | 2.5%         | 1.4%        |
| All            | 4.3%         | 2.9%        |

DER is unchanged, because it scores pyannote's turns and only the words'
speakers change. The check took 4 to 16 seconds a meeting.

The limits were set on the Dec. 10 votes, then checked on roll calls from five
other recordings. The wider margin for a name called only once was added after
the Portland meeting showed one wrong vote, so that meeting is not a clean test
of it.

| Recording                                 | Votes | Right before | Right after | No speaker | Wrong after |
| ----------------------------------------- | ----- | ------------ | ----------- | ---------- | ----------- |
| Clackamas BCC, Dec. 10                    | 21    | 4            | 20          | 1          | 0           |
| Clackamas BCC, Dec. 3 (`WihTFpJ9XLA`)     | 33    | 8            | 32          | 1          | 0           |
| Clackamas BCC, Nov. 12 (`Tmp_8dHNcjE`)    | 16    | 6            | 12          | 4          | 0           |
| Clackamas BCC, Oct. 29 (`BgXH-B26NSA`)    | 8     | 2            | 8           | 0          | 0           |
| North Clackamas School Board, Nov. 19     | 10    | 3            | 9           | 1          | 0           |
| Portland safety committee (`NH53R8_WB1o`) | 15    | 4            | 10          | 5          | 0           |
| All                                       | 103   | 27           | 91          | 12         | 0           |

In the four county meetings, 15 of 18 seconds went to the person the chair then
named, and the other three have no speaker.

These votes have no hand labels. The right person is whoever's name was called.
Which speaker number is theirs came from matching voices to the Dec. 10 meeting
for the county, and from who speaks after being introduced for the others. The
Portland vice chair's number is the least certain, since no introduction names
that voice. The recordings cover three bodies that call names one at a time;
votes taken by "all in favor" are not checked. Someone who only votes and never
speaks at length has no voice to match, so their votes stay without a speaker.

### A wrong vote found after launch

On December 28, 2026, the first older meeting redone with this check (Clackamas
BCC, July 9) credited all three of one commissioner's votes to the county
administrator. The commissioner's "Aye" barely matched their own long turns
(0.14). The administrator (0.29) and the chair (0.28) both matched better. Once
the chair was placed on another name and ruled out, the administrator looked
like a clear winner.

Two rules now prevent this. Someone who calls a name in any roll never gets that
name's votes; here the administrator had called the first roll. And a voice that
trails one already ruled out by more than 0.05 isn't used, since it is only the
best of what's left. A name inside a longer sentence rules nobody out: a
Portland councilor who moved "Smith One" is Councilor Smith.

In a rerun of that meeting on the same recording, 7 of the 13 votes are right, 6
have no speaker and none are wrong. None of the 103 votes in the table above
changed. The two rules were written from this meeting, so it is not a clean test
of them, and other recordings may still have a wrong vote.

## Reproduction and visitor check

From the repository root, validate the labels and regenerate the report from the
committed scores with the
[evaluation harness](../../tools/diarization-eval/README.md).

```sh
uv run --frozen --project tools/diarization-eval omp-eval labels
uv run --frozen --project tools/diarization-eval omp-eval report
pnpm exec oxfmt tools/diarization-eval/results/report.md
```

To recompute the scores, run
`uv run --frozen --project tools/diarization-eval omp-eval score --baseline cohere`
before `report` **only with the complete run cache**. It overwrites
`results/summary.json` with whatever runs are present.

### Caption comparisons

The planned rough comparisons with Zoom's speaker labels (Happy Valley) and
YouTube's captions (North Clackamas) were skipped at Hunter's choice on December
27, 2026. The scores above come only from the hand-labeled excerpts.

### Visitor check

On December 27, 2026, the full Dec. 10 business meeting from
`runs/cohere+pyannote/clackamas-bcc-2026-12-10` was loaded into a disposable
local D1 and opened signed out at `c58463d`. It was loaded twice: from
`trial.json`, with the `Speaker N:` prefix in the text, and from `lines.json`,
with the numeric speaker field the live worker sends.

- Both forms showed all 60 paragraphs, 179 speaker turns and 13 speakers, and
  every label and its words matched the run. The numeric form also matched in
  dark mode and at phone width, with no sideways scrolling.
- At 13:00–23:00 the hand-offs between the chair, the clerk and the commenters
  read clearly.
- Around 29:54 the page shows the labels as stored, including pyannote's
  mistakes: the motion and its second both appear under Speaker 12, and some
  "Aye" votes appear under the clerk's number. This is the weakness described
  above, not a display fault.
