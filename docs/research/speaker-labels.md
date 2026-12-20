# Speaker labels for machine transcripts

<!-- cspell:ignore MOSS VibeVoice -->

Research for [#147](https://github.com/htunnicliff/public-meetings-app/issues/147)
and [#157](https://github.com/htunnicliff/public-meetings-app/issues/157).
Measurements were collected December 18–19, 2026, on the transcription worker
Mac. This report summarizes the scored runs in
[`summary.json`](../../tools/diarization-eval/results/summary.json), already
merged in [#170](https://github.com/htunnicliff/public-meetings-app/pull/170).
It does not rerun the models.

## Summary

- Keep Cohere Transcribe 2 for words and use **pyannote Community-1 without a
  speaker-count hint** for anonymous speakers. It scored 8.7% diarization error
  rate (DER), against 25.4% for Nemotron on this test set. All five whole-meeting
  speaker counts were within two of the estimated count.
- The important qualification: pyannote failed the one-ID-per-person bar.
  Short turns, particularly roll-call votes and motions, may be attributed to
  the wrong voice. A machine speaker label is not evidence of a person's
  identity or vote.
- It adds about 98 seconds of processing per audio hour (3.25 times the
  Cohere-only time). The original relative speed bar was too strict for the
  background worker. Judge absolute throughput instead.
- Nemotron's hard cap of eight speakers disqualifies it for every whole
  recording in this test. No separate small-body path is justified by these
  data. MOSS and VibeVoice were not run.
- The selected design is already in
  [ADR 0017](../adr/0017-speaker-labels.md) and implemented by
  [#177](https://github.com/htunnicliff/public-meetings-app/pull/177).

## Setup and reference quality

The machine was an Apple M5 Pro with 48 GiB unified memory, macOS 27.3. The
Cohere baseline used Python 3.14.11 on Apple Silicon, MLX, the 8-bit model,
English verbatim transcription, word timestamps, and 10-minute chunks.
Diarizers saw the whole 16 kHz mono recording once; the merge assigned each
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
[#159](https://github.com/htunnicliff/public-meetings-app/issues/159) is excluded.

The [test set](../../tools/diarization-eval/testset.json) contains five meetings,
470.8 minutes in total, with mixed remote and in-room voices. C4 Metro replaced
the Planning Commission because the latter had no recordings available.

The six planned excerpts became five (50 minutes, 338 reference turns).
Happy Valley's excerpt was dropped because overlapping speech made it an
unreliable reference; its full recording still contributes timing and estimated
speaker count. The reference labels were drafted from Cohere words and times,
minutes, packets and caption hints without looking at candidate outputs.
Hunter listened to five clips totaling 11 minutes 52 seconds (98 turns), and
[#167](https://github.com/htunnicliff/public-meetings-app/pull/167) records three
school-board lines reattributed to the chair. The committed reference turns
and reviewed clips agree on roles and boundaries to within 1 ms when the
reference is cropped to the clip. This checks the saved labels, not the
original uncorrected drafts or the audio: the unreviewed portions still
contain uncertain attributions and the references are not independent
verbatim transcriptions.

DER uses a ±0.25-second collar and scores overlap. It includes missed speech,
false alarms and speaker confusion, weighted by scored reference speech time.
Word error rate (WER) uses Whisper's English normalizer; cpWER measures word
errors after matching speakers, and tcpWER additionally constrains the matching
by time (5-second collar). Corpus word errors are weighted by reference word
count. The count check compares distinct IDs across the full recording to
estimated counts from records and text, not verified counts of every voice.
The consistency check uses each role's principal ID in its labeled excerpts,
requires at least one second of shared speech, and fails if an ID has multiple
principal roles or the principal ID changes across excerpts of a meeting.

## Results against the original bars

✓ meets the original bar; ✗ misses it; – does not apply.

| System                 | DER     | WER    | cpWER   | tcpWER  | Count miss | Consistent | Pipeline RTF | Peak footprint |
| ---------------------- | ------- | ------ | ------- | ------- | ---------- | ---------- | ------------ | -------------- |
| `cohere`               | –       | 0.2% ✓ | –       | –       | –          | –          | 0.0121 ✓     | 13.6 GiB ✓     |
| `cohere+pyannote`      | 8.7% ✓  | 0.2% ✓ | 4.3% ✓  | 5.1% ✓  | 2 ✓        | no ✗       | 0.0393 ✗     | 13.6 GiB ✓     |
| `cohere+pyannote-hint` | 8.7% ✓  | 0.2% ✓ | 4.3% ✓  | 5.1% ✓  | 2 ✓        | no ✗       | 0.0391 ✗     | 13.6 GiB ✓     |
| `cohere+nemotron`      | 25.4% ✗ | 0.2% ✓ | 34.9% ✗ | 36.6% ✗ | 12 ✗       | no ✗       | 0.0129 ✓     | 13.6 GiB ✓     |

The original bars were DER under 15%, cpWER and tcpWER each within five
percentage points of plain WER, WER no more than one point worse than the
baseline, speaker count off by no more than two, one distinct ID per person,
pipeline RTF no more than 25% above the baseline, and at least 4 GiB of memory
headroom. The count column is the worst absolute count error over the five
meetings. RTF is processing time divided by audio duration.

Plain WER is 17 errors across 7,504 reference words (0.23%) for every combined
path because they all reuse the same Cohere words. The references were drafted
from Cohere's transcript, so this low figure is not an independent estimate of
speech recognition accuracy. It does establish that adding speaker labels
did not change the scored words. Pyannote's cpWER and tcpWER exceed plain WER by
4.04 and 4.88 percentage points respectively, both within the original bar.

The standalone diarizers have the same DER, count and consistency scores as
their combined paths, but have no word-based scores. Their measured RTF and
peak process footprints:

| Diarizer        | RTF    | Peak footprint |
| --------------- | ------ | -------------- |
| Pyannote        | 0.0272 | 5.8 GiB        |
| Pyannote + hint | 0.0270 | 5.8 GiB        |
| Nemotron        | 0.0008 | 2.8 GiB        |

MOSS-Transcribe-Diarize was skipped at Hunter's direction
([#155](https://github.com/htunnicliff/public-meetings-app/issues/155)).
VibeVoice-ASR was skipped because the machine has 48 GiB rather than the
planned 64 GiB or more
([#156](https://github.com/htunnicliff/public-meetings-app/issues/156)).
Neither has measured accuracy, throughput or memory results.

## Whole-meeting counts and cost

| Meeting (2026)                   | Audio (min) | Expected | Pyannote | Nemotron | Cohere (s) | Pyannote (s) | Nemotron (s) |
| -------------------------------- | ----------- | -------- | -------- | -------- | ---------- | ------------ | ------------ |
| Clackamas BCC, Dec. 10           | 64.9        | 14       | 13       | 8        | 46.7       | 114.5        | 6.1          |
| Clackamas policy, Dec. 1         | 75.5        | 13       | 11       | 8        | 54.1       | 121.5        | 3.2          |
| C4 Metro, Nov. 18                | 88.6        | 12       | 13       | 8        | 66.0       | 144.1        | 3.8          |
| Happy Valley, Nov. 17            | 115.9       | 16       | 15       | 8        | 81.8       | 187.3        | 4.6          |
| North Clackamas schools, Nov. 19 | 126.0       | 20       | 20       | 8        | 93.3       | 202.1        | 4.9          |

Cohere alone took 43.6 seconds per audio hour. The combined pyannote path took
141.7 seconds per audio hour, or 98.1 seconds more. The recorded peak for each
combined path is the larger of the two separately measured process footprints,
not a simultaneous-memory measurement or a fresh end-to-end worker run. The
13.6 GiB maximum is comfortably below the 44 GiB process-footprint limit on
this machine, but available system memory and the production worker's peak
with both models loaded must still be checked separately.

The hinted run set the maximum speaker count to the estimate plus two. It
produced identical labels on all five meetings and saved less than a second
per audio hour of measured pipeline time. Meeting counts are uncertain and
some bodies may have many unexpected voices; do not require a count hint.

## Quality by excerpt

| Excerpt (recording time)     | Pyannote DER | Pyannote cpWER | Pyannote tcpWER | Nemotron DER | Nemotron cpWER | Nemotron tcpWER |
| ---------------------------- | ------------ | -------------- | --------------- | ------------ | -------------- | --------------- |
| Public comment (13:00–23:00) | 15.3%        | 0.3%           | 2.9%            | 31.5%        | 55.3%          | 57.9%           |
| Roll call (23:30–33:30)      | 10.3%        | 13.5%          | 14.7%           | 6.1%         | 7.7%           | 8.1%            |
| Policy (50:00–1:00:00)       | 3.9%         | 3.8%           | 3.9%            | 21.4%        | 28.5%          | 28.7%           |
| C4 Metro (1:02:30–1:12:30)   | 6.9%         | 2.3%           | 2.6%            | 20.1%        | 8.2%           | 10.0%           |
| School board (28:00–38:00)   | 6.4%         | 2.5%           | 2.7%            | 47.6%        | 72.6%          | 76.3%           |

The overall pyannote DER is 8.7%, including about 7.3 percentage points of
missed speech, 0.4 of false alarms and 1.1 of speaker confusion (rounded).
The public-comment excerpt narrowly misses the 15% DER target if the target
is applied per excerpt (15.3%). Its speaker confusion is only 0.02%; its
errors are almost entirely missed speech, and each of the three commenters
has their own principal ID. The vote excerpt is the opposite: speaker-aware
word error is substantially above the aggregate bar despite acceptable DER.

Examples and risks, all times from the start of the recordings:

- Dec. 10 BCC, 13:00–23:00: Nemotron assigns two commenters the same ID,
  and that ID also belongs to two commissioners in the later excerpt.
  Pyannote keeps the three commenters separate.
- Dec. 10 BCC, 23:30–33:30: pyannote shares one principal ID between the
  clerk and two commissioners, and another between two commissioners.
  The reference notes include a particularly tight motion/second at about
  29:54–29:56 (see
  [vote notes](../../tools/diarization-eval/reference/bcc-votes.notes.md)).
  One-word votes may be merged with the preceding voice. Nemotron has lower
  DER and cpWER in this window, but very poor performance in public comment.
  This is not evidence that Nemotron is safe for labeling votes.
- Dec. 1 policy session, 50:00–1:00:00: the long presentation turns separate
  well, but counsel and staff-3 share a principal ID. The latter's response
  at approximately 59:48 is itself an uncertain reference attribution (see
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
Those out-of-cap scores document the failure mode, not an estimate of
Nemotron's performance within its supported range. There are no within-cap
whole meetings in this data set, so a separate cheap path for small bodies
cannot be recommended without new tests and a reliable way to know that a
recording will never exceed the cap.

## Recommendation and revised bars

Keep unhinted Community-1 with Cohere. Preserve the original measured accuracy
bars and their failures; use labels as anonymous navigation aids, not verified
attribution. Do not infer identities or who voted from these labels.
If short speech routinely needs accurate attribution, revisit MOSS or another
joint model and add a vote-specific independently annotated test set.

For the background worker, replace the relative speed threshold with a
proposed absolute throughput target of RTF ≤ 0.05 (three minutes of processing
per audio hour). The measured combined path of 0.0393 is inside that proposed
budget. Verify it with real worker jobs and revisit it if the queue develops
a backlog. Keep the memory-headroom target and check it on the smallest
supported Mac. Do not relax the one-to-one consistency target for named speakers;
that work belongs to
[#179](https://github.com/htunnicliff/public-meetings-app/issues/179).

## Reproduction and remaining checks

On the worker Mac, the cached outputs can be scored again without new model
runs with the [evaluation harness](../../tools/diarization-eval/README.md):

```sh
uv run --project tools/diarization-eval omp-eval labels
uv run --project tools/diarization-eval omp-eval score --baseline cohere
uv run --project tools/diarization-eval omp-eval report
```

The scored summary is already on main; it is not changed by this report.
The caption cross-checks requested in #157 (rough whole-meeting DER against
Happy Valley's Zoom labels, and rough WER against the school board's YouTube
captions) are not in the committed score files. Those captions and full run
outputs are kept in the Mac's evaluation cache. These are pending, and neither
caption source should be treated as ground truth. Use the harness's
`diarization_scores` with `zoom.rttm` and each diarizer's `speakers.rttm`,
covering the full 6,951.616 seconds of the Happy Valley recording. Use
`word_errors` with the school board's `youtube.ref.txt` and text from Cohere's
`words.json` (shared by all combined paths). Keep the source captions and
full transcripts out of the repository.

The remaining visitor check also requires the cached full-meeting output:
load one of the pyannote trial transcripts into the local site's D1, inspect
several changes in speakers and attach a screenshot to #147. In particular
check the public-comment hand-offs and the limitations at roll call. #177
reported a passing speaker-label end-to-end test and a real-model three-minute
scratch-worker smoke test, which are useful but do not substitute for that
full-meeting check.
