# Transcription worker

The `omp-transcribe` command turns an Apple Silicon Mac into a transcription
worker for the site. It authorizes the computer through your browser, installs a
background LaunchAgent, asks the site for jobs over HTTPS, prefers each
recording's audio from the Internet Archive, transcribes it locally with
[Cohere Transcribe 2](https://huggingface.co/CohereLabs/cohere-transcribe-2.0)
through [mlx-audio](https://github.com/Blaizzy/mlx-audio), labels who is
speaking with
[pyannote Community-1](https://huggingface.co/pyannote/speaker-diarization-community-1),
and posts the text back. When the Archive has no MP3, it can fetch one public
YouTube recording with `yt-dlp`; it keeps no audio after a job and opens no
ports.

## What you need

- An Apple Silicon Mac (M1 or later). 16 GB of memory is comfortable without
  speaker labels; with them, use 32 GB or more. In the trials Cohere peaked at
  13.6 GiB and pyannote at 5.8 GiB, and the worker keeps both loaded. The 8-bit
  model takes about 3 GB on disk; PyTorch and pyannote add about 2 GB.
- Homebrew, then:

  ```sh
  brew install uv ffmpeg
  ```

`uv` installs Python, `mlx-audio`, and `yt-dlp` in a stable per-user
environment. `ffmpeg` splits recordings into 10-minute pieces.

- For speaker labels, a free [Hugging Face](https://huggingface.co) account that
  has accepted the terms on the
  [model's page](https://huggingface.co/pyannote/speaker-diarization-community-1),
  and its token saved on the Mac:

  ```sh
  brew install huggingface-cli
  hf auth login
  ```

  The worker reads the token `hf auth login` saves
  (`~/.cache/huggingface/token`); it never stores or logs it. Skip this and pass
  `--no-speakers` to setup to transcribe without labels.

## Set it up

From a checkout of this repository, run one command:

```sh
uv run --project tools/transcribe-worker omp-transcribe setup
```

`setup` prompts for a name for the computer (defaulting to its hostname), prints
a URL and code, and opens the site's browser authorization page. Sign in as an
admin and approve the request; return to the terminal and setup finishes on its
own. It never asks you to copy a token.

`setup` checks for Apple Silicon, `uv`, and `ffmpeg` before changing local
state. It stores the dedicated worker credential in the macOS Keychain and
writes the non-secret site, name, and model to:

```text
~/Library/Application Support/OpenMinutes/transcribe-worker/config.json
```

The runnable worker and its `mlx-audio` environment live beside that file, so
the background worker keeps working if the repository checkout moves or the `uv`
download cache is cleared. Setup installs and starts:

```text
~/Library/LaunchAgents/org.openminutesproject.transcribe-worker.plist
```

with `launchctl bootstrap`. Its log is:

```text
~/Library/Logs/OpenMinutes/transcribe-worker.log
```

The worker starts at login and restarts after a crash. If its credential is
revoked, it logs a clear message and exits cleanly, so launchd does not retry in
a loop. Run `setup` again to authorize the computer and replace the revoked
credential; a valid existing credential is reused without another browser
approval or duplicate worker row.

Setup options:

- `--site` points at another copy of the site. The default is
  `https://openminutesproject.org`; plain HTTP is accepted only for localhost.
- `--name` names this computer in the admin. Supplying it makes setup
  non-interactive apart from browser authorization.
- `--model` picks an mlx-audio speech model, or `test-echo` to exercise the
  protocol without loading a model. The default is
  `mlx-community/cohere-transcribe-2.0-8bit`.
- `--no-speakers` leaves out speaker labels, and with them PyTorch, pyannote and
  the Hugging Face token. With labels (the default), setup installs pyannote and
  downloads its model, so the first job doesn't wait for it. If the model won't
  load, setup stops with the reason and leaves the worker stopped; fix it and
  run setup again.

In the site's admin, under **Transcription**, choose **A transcription worker**
as the engine for new jobs. Enrolling a computer does not change that setting.

## Commands

Setup prints the stable worker command. After setup, run the other commands with
it (or, from a checkout, with
`uv run --project tools/transcribe-worker omp-transcribe`):

```sh
worker="$HOME/Library/Application Support/OpenMinutes/transcribe-worker/venv/bin/omp-transcribe"
"$worker" run                           # foreground with the Keychain credential
"$worker" status                        # installation, service, site, worker, model, log
"$worker" logs --follow                 # tail the persistent log
"$worker" uninstall                     # stop and remove agent, files, config, Keychain item
```

Rerun the setup command above to authorize, update, or restart the background
worker.

To update an installed worker that is already running, pull the latest changes
from this repository and rerun setup from the checkout:

```sh
git pull
uv run --project tools/transcribe-worker omp-transcribe setup
```

Setup reuses the valid Keychain credential without another browser approval,
rebuilds the stable environment with `yt-dlp`, and restarts the LaunchAgent.
Stopping a worker partway through a job returns that job to the queue through
the lease rules. If you installed with a non-default `--model` or
`--no-speakers`, pass the same options again so setup keeps them. No separate
update command is needed.

`run` supports the existing tuning options: `--once`, `--chunk-minutes`,
`--idle-minutes`, `--model` (including `test-echo`), `--speakers` or
`--no-speakers`, and `--site`. It reads the credential from the Keychain and
never prompts when launchd starts it. A job that is interrupted returns to the
queue through the site's existing lease rules.

## How it talks to the site

Setup uses Better Auth's device authorization flow (`POST /api/auth/device/code`
and `/api/auth/device/token`). The browser approval creates only a one-time
Better Auth session; the CLI immediately exchanges it through
`POST /api/transcription-worker/enroll` for a dedicated `omtw_…` worker
credential and revokes the temporary session. The worker credential is valid
only for the worker API and stays in the macOS Keychain.

All worker requests carry `Authorization: Bearer <worker-credential>`; revoking
the worker in the admin takes effect on its next request.

| Request                                             | What it does                                                          |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| `GET /api/transcription-worker/status`              | Checks that the stored worker credential is still valid.              |
| `POST /api/transcription-worker/jobs/claim`         | Takes the next waiting job for an hour, or answers 204 when none.     |
| `POST /api/transcription-worker/jobs/:id/heartbeat` | Extends the hour; sent after each 10-minute piece.                    |
| `POST /api/transcription-worker/jobs/:id/result`    | `{ model, diarizer?, segments: [{ start, text, speaker? }] }`. Saves. |
| `POST /api/transcription-worker/jobs/:id/fail`      | `{ error }`. Requeues the job; after three tries it's marked failed.  |

A job whose lease runs out goes back to the queue for any worker.

## Speaker labels

Before cutting a recording into pieces, the worker converts the whole recording
to one 16 kHz WAV and runs pyannote on it, so a speaker keeps one number across
the meeting; numbering per piece would restart every 10 minutes. It then
transcribes the pieces with Cohere, gives each word the speaker whose turns
cover most of it, and starts a new line at each change of speaker. Speakers are
numbered 1, 2, … in order of first speech, sent as each segment's `speaker`, and
`diarizer` names the model. The site keeps the numbers beside the text, not in
it, so they aren't searched, and the transcript page shows "Speaker 1".

The speaker pass adds about 1.6 minutes per hour of audio on an M5 Pro. The
worker sends a heartbeat after it. If it fails, the worker logs why and saves
the text without labels. Labels are reliable for turns of a few seconds or more.
One-word roll-call votes often land on the clerk's or a neighbor's number.

To add labels to a transcript made without them, an admin chooses **Redo with
speaker labels** on the meeting's page, or for a whole public body under
**Transcription**. The worker does these after any new recordings, and the new
text replaces the old.

pyannote is pinned to the revision the trials scored (`speakers.py`). Score a
new revision with `tools/diarization-eval` before moving the pin, and see
[ADR 0017](../../docs/adr/0017-speaker-labels.md) for the decision.

## Archive and YouTube audio

The site prefers an Internet Archive MP3 for every job. If the Archive has no
MP3 and an admin selected the transcription-worker engine, a new or manually
requested job may name one public YouTube video instead. The worker sends its
audio-source capabilities when asking for work. Older workers that omit them
continue to receive Archive jobs only, and an updated worker still accepts the
older Archive-only response shape.

For a YouTube job, the worker accepts only the canonical single-video URL the
site constructs from an 11-character ID. It runs `yt-dlp` without a shell and
with playlist handling disabled and local `yt-dlp` configuration ignored.
Playlists, private videos, members-only videos, and content YouTube otherwise
refuses fail the job with a concise error and are reported to the site. The
worker supplies no cookies or account credentials and does not try another URL.

The job's media, partial downloads, and converted chunks live in a private
temporary directory. The worker deletes the source after splitting it and
removes the whole directory after success or any failure. Jobs still run one at
a time, and the result keeps the model name while the site records the source
URL.
