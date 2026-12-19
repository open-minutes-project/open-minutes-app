# 0017: Speaker labels from the transcription worker

## Context

Machine transcripts were one stream of text, so readers couldn't tell a
commissioner from staff or a public commenter. The trials in #147
(`tools/diarization-eval/results/report.md`) compared Nemotron 3 Diarization and
pyannote Community-1 against hand-labeled excerpts of our own meetings. Nemotron
caps a recording at 8 speakers, and Clackamas County meetings pass that.
pyannote Community-1 has no cap and met every accuracy bar: 8.7% DER, cpWER 4.3%
against 0.2% plain WER, speaker counts off by 2 or fewer. It is slower than the
bar set (about 1.6 extra minutes per hour of audio), which is fine for a
background worker, and it merges speakers on one-word roll-call votes.

## Decision

- The Mac transcription worker runs pyannote Community-1 once on the whole
  recording, before cutting it into pieces for Cohere, so a speaker keeps one
  number across the meeting. Each word takes the speaker whose turns cover most
  of it, and lines break at each speaker change. Cohere stays the transcriber.
- Speakers are anonymous numbers, 1, 2, … in order of first speech. Putting
  names on them is later work.
- The result API takes an optional `speaker` on each segment and an optional
  `diarizer` model name. `transcript.segments` stores `[startMs, text, speaker]`
  for a labeled line and `[startMs, text]` otherwise, so older rows and workers
  need no migration. The diarizer is recorded in the artifact's extras; the
  stored WebVTT carries `<v Speaker N>` voice spans.
- Labels are kept out of the text, so they aren't searched. The transcript page
  shows "Speaker N" from the stored numbers.
- If the speaker pass fails, the worker logs it and still saves the text without
  labels.

## Consequences

- The worker's environment adds PyTorch and pyannote.audio, and setup needs a
  Hugging Face token for the gated model (`hf auth login`). `--no-speakers`
  skips both.
- Roll-call votes may show under the clerk's or a neighbor's number. Readers
  should check votes against the minutes, which the page already points to.
- A new pyannote revision should be scored with `tools/diarization-eval` before
  the worker's pin moves.
