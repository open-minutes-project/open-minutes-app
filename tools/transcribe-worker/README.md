# Transcription worker

A script that turns a computer you own, such as a Mac, into a transcription
engine for the site. It asks the site for a job over HTTPS, downloads the
recording's audio from the Internet Archive, transcribes it locally with
[Cohere Transcribe 2](https://huggingface.co/CohereLabs/cohere-transcribe-2.0)
through [mlx-audio](https://github.com/Blaizzy/mlx-audio), and posts the text
back. It only makes outgoing requests, so it needs no open ports, and it keeps
no audio after a job.

## What you need

- A Mac with Apple Silicon (M1 or later). 16 GB of memory is comfortable; the
  8-bit model takes about 3 GB on disk.
- [Homebrew](https://brew.sh), then:

  ```sh
  brew install uv ffmpeg
  ```

  `uv` installs Python and mlx-audio for the script on its first run. `ffmpeg`
  splits the audio into 10-minute pieces.

## Set it up

1. In the site's admin, open **Transcription**, add a worker (such as "Hunter's
   Mac") and copy its token. It's shown once.
2. Under **Engine for new jobs**, choose **A transcription worker** and save. To
   redo existing Whisper transcripts too, press **Redo with the saved engine**.
3. Download [`transcribe-worker.py`](transcribe-worker.py) and run it:

   ```sh
   uv run transcribe-worker.py --token omtw_...
   ```

   The first job downloads the model from Hugging Face. The worker then checks
   for work every 10 minutes and keeps the Mac awake only while a job runs. Stop
   it with Ctrl-C; a job it was working on goes back to the queue within an
   hour.

Options: `--model` picks another mlx-audio speech model, such as
`mlx-community/cohere-transcribe-2.0-bf16` (more accurate, more memory) or
`mlx-community/cohere-transcribe-2.0-nano` for older Macs. Each transcript
records the model that made it. `--once` does one job and exits. `--site` points
at another copy of the site (default `https://openminutesproject.org`).

## Run it in the background

[`org.openminutesproject.transcribe-worker.plist`](org.openminutesproject.transcribe-worker.plist)
starts the worker when you log in and restarts it if it stops. Put the script
somewhere permanent, edit the plist's token and paths (`which uv` gives the
first one), then:

```sh
cp org.openminutesproject.transcribe-worker.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/org.openminutesproject.transcribe-worker.plist
tail -f /tmp/omp-transcribe-worker.log
```

To stop it: `launchctl unload` with the same path.

## How it talks to the site

All requests carry `Authorization: Bearer <token>`; revoking the worker in the
admin stops it at its next request.

| Request                                             | What it does                                                         |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| `POST /api/transcription-worker/jobs/claim`         | Takes the oldest waiting job for an hour, or answers 204 when none.  |
| `POST /api/transcription-worker/jobs/:id/heartbeat` | Extends the hour; sent after each 10-minute piece.                   |
| `POST /api/transcription-worker/jobs/:id/result`    | `{ model, segments: [{ start, text }] }`, `start` in ms. Saves it.   |
| `POST /api/transcription-worker/jobs/:id/fail`      | `{ error }`. Requeues the job; after three tries it's marked failed. |

A job whose lease runs out goes back to the queue for any worker. Test the
protocol without a model with `--model test-echo`.
