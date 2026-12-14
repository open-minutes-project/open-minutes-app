# Transcription worker

The `omp-transcribe` command turns an Apple Silicon Mac into a transcription
worker for the site. It authorizes the computer through your browser, installs a
background LaunchAgent, asks the site for jobs over HTTPS, downloads each
recording's audio from the Internet Archive, transcribes it locally with
[Cohere Transcribe 2](https://huggingface.co/CohereLabs/cohere-transcribe-2.0)
through [mlx-audio](https://github.com/Blaizzy/mlx-audio), and posts the text
back. It keeps no audio after a job and opens no ports.

## What you need

- An Apple Silicon Mac (M1 or later). 16 GB of memory is comfortable; the 8-bit
  model takes about 3 GB on disk.
- Homebrew, then:

  ```sh
  brew install uv ffmpeg
  ```

`uv` installs Python and `mlx-audio` in a stable per-user environment. `ffmpeg`
splits recordings into 10-minute pieces.

## Set it up

Run one command from any directory:

```sh
uvx --from "git+https://github.com/htunnicliff/public-meetings-app.git@main#subdirectory=tools/transcribe-worker" omp-transcribe setup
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

Rerun the `uvx` setup command above to authorize, update, or restart the
background worker.

`run` supports the existing tuning options: `--once`, `--chunk-minutes`,
`--idle-minutes`, `--model` (including `test-echo`), and `--site`. It reads the
credential from the Keychain and never prompts when launchd starts it. A job
that is interrupted returns to the queue through the site's existing lease
rules.

## How it talks to the site

Setup uses Better Auth's device authorization flow (`POST /api/auth/device/code`
and `/api/auth/device/token`). The browser approval creates only a one-time
Better Auth session; the CLI immediately exchanges it through
`POST /api/transcription-worker/enroll` for a dedicated `omtw_…` worker
credential and revokes the temporary session. The worker credential is valid
only for the worker API and stays in the macOS Keychain.

All worker requests carry `Authorization: Bearer <worker-credential>`; revoking
the worker in the admin takes effect on its next request.

| Request                                             | What it does                                                         |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| `GET /api/transcription-worker/status`              | Checks that the stored worker credential is still valid.             |
| `POST /api/transcription-worker/jobs/claim`         | Takes the oldest waiting job for an hour, or answers 204 when none.  |
| `POST /api/transcription-worker/jobs/:id/heartbeat` | Extends the hour; sent after each 10-minute piece.                   |
| `POST /api/transcription-worker/jobs/:id/result`    | `{ model, segments: [{ start, text }] }`, `start` in ms. Saves it.   |
| `POST /api/transcription-worker/jobs/:id/fail`      | `{ error }`. Requeues the job; after three tries it's marked failed. |

A job whose lease runs out goes back to the queue for any worker.
