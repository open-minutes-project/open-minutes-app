# 0017: Speaker labels from the transcription worker

## Context

Machine transcripts were one stream of text, so readers couldn't tell a
commissioner from staff or a public commenter. The trials in #147
(`tools/diarization-eval/results/report.md`) compared Nemotron 3 Diarization and
pyannote Community-1 against hand-labeled excerpts of our own meetings. Nemotron
caps a recording at 8 speakers, and Clackamas County meetings pass that.
pyannote Community-1 has no fixed cap. It met the aggregate error-rate and
speaker-count targets with 8.7% DER, 4.3% cpWER against 0.2% plain WER, and
counts within two of the estimates. It missed the consistency target because
some roles shared an ID, particularly on short roll-call votes. It also missed
the original relative speed target. The separate stage timings imply about 1.6
extra minutes per hour of audio, acceptable for a background worker. See the
[research findings](../research/speaker-labels.md) for the results and their
limitations.

## Decision

- The Mac transcription worker runs pyannote Community-1 once on the whole
  recording, before cutting it into pieces for Cohere, so a speaker keeps one
  number across the meeting. Each word takes the speaker whose turns cover most
  of it, and lines break at each speaker change. Cohere stays the transcriber.
- pyannote finds when a short remark starts and ends but often gives it to the
  wrong person, so the worker then checks short remarks by voice (`recheck.py`,
  #215). Each is compared with everyone's longer turns. In a roll call, all
  votes cast after the same name are compared together, and the person calling
  the names is ruled out. A vote or a second that matches nobody clearly is
  stored without a speaker, and the page says "Unknown speaker": no label is
  better than crediting the wrong official.
- The background worker should take at most three minutes per audio hour for the
  full pipeline (real-time factor ≤ 0.05). This replaces the original limit of
  25% above the Cohere-only time. Verify it on live worker jobs.
- Speakers are anonymous numbers, 1, 2, … in order of first speech.
  [ADR 0021](0021-speaker-names.md) puts names on them.
- The result API takes an optional `speaker` on each segment and an optional
  `diarizer` model name. `transcript.segments` stores `[startMs, text, speaker]`
  for a labeled line and `[startMs, text]` otherwise, so older rows and workers
  need no migration. The diarizer is recorded in the artifact's extras; the
  stored WebVTT carries `<v Speaker N>` voice spans.
- Labels are kept out of the text, so they aren't searched. The transcript page
  shows "Speaker N" from the stored numbers, above that speaker's words, and
  gives a stray word cut off by a label change back to its sentence. Stored
  labels don't change.
- The page shows each motion and its vote in one block without speakers, from "I
  move" to the result, since even checked labels are least certain there
  (`apps/web/app/utils/transcript-votes.ts`). A vote counts only when someone
  calls for it ("call the poll", "all in favor") and answers or a result follow.
  After a long discussion only the vote itself goes in the block, so the people
  who spoke keep their labels. A vote worded some other way isn't recognized and
  keeps the usual labels. An attendance roll call gets a block too, from the
  first name to the last "Here", since its answers are as short.
- If the speaker pass fails, the worker logs it and still saves the text without
  labels.

## Consequences

- The worker's environment adds PyTorch and pyannote.audio, and setup needs a
  Hugging Face token for the gated model (`hf auth login`). `--no-speakers`
  skips both.
- Transcripts labeled before the voice check may show roll-call votes under the
  clerk's or a neighbor's number until they are transcribed again. Readers
  should check votes against the minutes, which the page already points to.
- A new pyannote revision should be scored with `tools/diarization-eval` before
  the worker's pin moves.
- Transcripts made before labels, or whose speaker pass failed, have none. The
  stored lines have only start times, too coarse to match with speaker turns, so
  an admin redoes the whole transcript: "Redo with speaker labels" on a meeting,
  or for a public body at `/admin/transcription`. The new text replaces the old,
  so links to a paragraph can stop matching. Redos wait behind new recordings.
- One meeting's labeled transcript can be redone too, "Redo transcript" on its
  page, for when the labels improve. Names people confirmed belong to the old
  numbers (ADR 0021), so the page warns that they are lost. There is no such
  redo for a whole body.
