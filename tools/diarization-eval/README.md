# Speaker-label evaluation harness

`omp-eval` compares speaker-label models ("Speaker 1", "Speaker 2", …) on our
own meeting recordings before any of them goes into the
[transcription worker](../transcribe-worker/README.md). Issue #147 has the plan,
the candidates and the bars; this folder is the shared tooling every run uses.

It reuses the worker's own code (`download`, `fetch_youtube`, `split_audio`,
`words_to_lines`) through a path dependency, so the text it scores is the text
the worker would save. It never touches the installed worker.

## Setup

On any machine, the core and its tests need only `uv` (Linux needs a C compiler,
since `meeteval` builds from source):

```sh
uv run --project tools/diarization-eval pytest tools/diarization-eval/tests
```

On the worker Mac, add `ffmpeg` (`brew install ffmpeg`) and the model packages
for the run you're doing. Model packages are optional extras so the core
installs without them; each run sub-issue adds its own:

```sh
uv sync --project tools/diarization-eval --extra mlx
```

Then run commands with `uv run --project tools/diarization-eval omp-eval …`.

## Where files go

Large files stay out of the repository (ADR 0013). They live in the working
directory, `~/Library/Caches/OpenMinutes/diarization-eval/`, or wherever
`OMP_EVAL_DIR` points:

| Path                       | What                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `audio/<meeting>/`         | The fetched source (`source`, `youtube.*` or `zoom.mp4`, plus Zoom's `zoom.vtt`) and `full.wav`, 16 kHz mono |
| `captions/<meeting>/`      | Existing captions and the rough references made from them (`omp-eval captions`)                              |
| `kit/<excerpt>/`           | Each excerpt's labeling kit (`omp-eval kit`)                                                                 |
| `review/`                  | Hunter's listening clips (`omp-eval review`)                                                                 |
| `excerpts/<excerpt>.wav`   | Each excerpt, cut sample-exact from `full.wav`, for labeling                                                 |
| `runs/<system>/<meeting>/` | One system's output for one whole meeting (below)                                                            |
| `model.lock`               | The one-model-at-a-time lock                                                                                 |

Committed here: `testset.json`, the hand labels and references in `reference/`,
and scored summaries in `results/`. References use roles (`chair`,
`commissioner-2`, `staff-1`, `commenter-4`), never names.

### The common output format

Every run writes, in `runs/<system>/<meeting>/`:

- `speakers.rttm`: speaker turns, for diarizers and joint models.
- `words.json`: `[{start, end, word, speaker?}]` in seconds, for transcribers
  and joint models.
- `lines.json`: the worker's rows, `[startMs, text]` for text only, or
  `[startMs, text, "Speaker N"]` once words have speakers.
- `trial.json`: `[startMs, "Speaker N: text"]`, the form the transcript page
  already shows as turns.
- `run.json`: model repo and revision, settings, machine (chip, memory, macOS),
  wall time, real-time factor, peak memory, and whether a worker job overlapped.
- `raw.json`: the model's own output, when the adapter keeps it.

## Commands

| Command                                    | What it does                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `omp-eval check`                           | Lock holder, memory pressure, whether the worker is mid-job, the machine                                                                   |
| `omp-eval prepare [MEETING…]`              | Fetch audio as the worker does, make `full.wav`, cut excerpt WAVs (skips what exists)                                                      |
| `omp-eval systems`                         | List registered model adapters                                                                                                             |
| `omp-eval run SYSTEM [MEETING…] [--wait]`  | Run one adapter on whole recordings under the lock, writing the files above                                                                |
| `omp-eval merge WORDS SPEAKERS [--name N]` | Give a transcriber's words the diarizer's speakers, as system `WORDS+SPEAKERS`; `--recheck` adds the worker's voice check of short remarks |
| `omp-eval labels [EXCERPT…]`               | Check `reference/<excerpt>.txt` and write `.rttm`, `.seglst.json` and `.ref.txt` beside it                                                 |
| `omp-eval captions [MEETING…]`             | Save existing captions as rough whole-meeting references: Zoom's speaker turns, YouTube's text                                             |
| `omp-eval kit [EXCERPT…]`                  | Build each excerpt's labeling kit from the baseline's words and existing captions (see `LABELING.md`)                                      |
| `omp-eval review [--per-excerpt 1]`        | Cut Hunter's listening clips from the drafted labels; writes `reference/review/clips.json`                                                 |
| `omp-eval cost [SYSTEM]`                   | Time, RTF and peak memory per meeting; writes `results/baseline.json` for `cohere`                                                         |
| `omp-eval score [--baseline cohere]`       | Score every run on every labeled excerpt; writes `results/summary.json`                                                                    |
| `omp-eval report`                          | Write `results/report.md`: every system against #147's bars, then each excerpt                                                             |

Audio sources are `archive` (an MP3 URL) and `youtube` (a video ID), fetched
with the worker's own code, plus `zoom` (a share link) for Happy Valley, whose
recordings live only on Zoom. A meeting's `caption_video_id` names the YouTube
video whose captions serve as a rough text reference when its audio comes from
the Archive.

Meeting and excerpt IDs come from `testset.json`, which is validated on every
command: unknown fields, bad times, overlapping excerpts and malformed audio
sources are errors.

A typical comparison:

```sh
omp-eval prepare
omp-eval run cohere        # today's worker path, the baseline (#151)
omp-eval run pyannote      # #154
omp-eval merge cohere pyannote
omp-eval captions && omp-eval kit
omp-eval labels            # once the labels are drafted (#152)
omp-eval review            # Hunter's listening clips
omp-eval score && omp-eval report
```

### How it scores

Systems run on full recordings; scoring crops to each excerpt's window.

- **Merge:** each word takes the speaker whose turns cover most of it; a word in
  a gap keeps the previous word's speaker. With `--recheck`, short remarks and
  votes are then checked by voice (`omp_transcribe.recheck`), which changes the
  word scores but not DER, since DER scores the diarizer's turns. Lines follow
  the worker's `words_to_lines` rules and also break at every speaker change.
- **DER:** pyannote.metrics with `collar=0.5` (±0.25 s) and overlap scored,
  restricted to the excerpt with a UEM; purity and coverage alongside.
- **cpWER and tcpWER:** meeteval (tcpWER collar 5 s), on lines.
- **WER:** jiwer, after Whisper's English normalizer, the same normalizer the
  speaker-aware rates use.
- **Speaker count:** distinct IDs over the whole meeting against the manifest's
  `expected_speakers`.
- **Consistency:** each reference role's main system ID per excerpt; a role is
  split if that ID changes between excerpts of one meeting, and an ID is shared
  if it is the main ID of two roles.

### Reference labels

`LABELING.md` explains how agents draft them and Hunter spot-checks them.
`reference/<excerpt-id>.txt` is an Audacity label export: one
`start<TAB>end<TAB>role: words` line per turn, times relative to the excerpt
WAV. Labels may overlap where two people talk at once. A line without a
lowercase role, or a file in any other format, fails loudly with its line
number.

## Adding a model

Add a module to `src/omp_eval/adapters/` that registers a factory:

```python
from omp_eval.systems import ModelInfo, Output, register

@register("pyannote")
class Pyannote:
    name = "pyannote"
    kind = "diarize"  # or "transcribe" or "joint"

    def info(self) -> ModelInfo:
        return ModelInfo("pyannote/speaker-diarization-community-1", "<revision>", {})

    def run(self, audio, scratch) -> Output:
        import torch  # model packages only inside run()
        ...
        return Output(turns=turns)
```

`audio.full_wav` is the whole recording; `audio.worker_chunks(folder)` gives the
worker's own 10-minute pieces with their offsets. Import model packages inside
`run` and put them in an optional extra in `pyproject.toml`, so the core still
installs and tests on Linux. `fake-transcribe` and `fake-diarize` in
`systems.py` are the examples the tests use.

## Rules on the shared Mac

The worker Mac is also the project's live transcription worker. #147 has the
full rules; the harness enforces what it can:

- **Leave the worker alone.** Never touch its `venv`, config, LaunchAgent or
  Keychain item, and don't run `omp-transcribe setup`, `uninstall` or `run`.
- **One heavy model at a time,** across all agents: `omp-eval run` takes
  `model.lock` and fails if another run holds it (`--wait` queues instead).
  Anything that loads a model outside `omp-eval run` must take the lock too
  (`omp_eval.safety.model_lock`).
- **Memory:** `run` refuses to start unless macOS reports normal memory
  pressure, and records peak memory: the process's peak physical footprint (as
  `/usr/bin/time -l` reports it), max RSS, and MLX's or MPS's own peak when
  loaded. Leave at least 4 GB free.
- **Clean timings:** `run` reads the worker log
  (`~/Library/Logs/OpenMinutes/transcribe-worker.log`) and marks
  `worker_overlap` if a job ran during the run. Rerun those timings.
- **No media in the repo:** audio, WAVs, model outputs and caches stay in the
  working directory.
- **Report on the issue** before closing it; code changes go through a PR.
