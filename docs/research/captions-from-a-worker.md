# Fetching existing captions from a Worker

<!-- cspell:ignore Czbqv timedtext youtubei innertube -->

Spike for issue #35. Checked 2026-12-12. The throwaway prototype was a route in
the web app
([PR #64](https://github.com/open-minutes-project/open-minutes-app/pull/64),
commit `128e129`), run from the production Worker and then removed.

## Recommendation

- **Clackamas County: take captions from the Internet Archive mirror**
  (collection `cg_0838`), never from YouTube. A Worker can find the item by
  YouTube ID, read its file list, and fetch and parse the English `.vtt` in
  about 2.5 seconds. This needs no key and no YouTube request.
- **Clackamas meetings without captions** (Board business meetings since January
  2023): run Whisper on the Archive item's `.mp3`. The Archive serves byte
  ranges to a Worker, so the audio can be transcribed in chunks without storing
  it.
- **NCSD: no legitimate per-video route exists today.** YouTube's API won't hand
  out another channel's captions, and nobody mirrors the district's channel to
  the Archive. Backfill from DistrictView (CC0, about six months behind) and
  link the YouTube video until then. Two ways to close the gap, both needing a
  person: ask the district to share its caption files, or ask the `cg_0838`
  volunteer whether they'd mirror the district channel too.
- **Don't use YouTube's undocumented caption endpoints** (`timedtext`,
  `youtubei/v1/player`). They break YouTube's Terms of Service, and they already
  fail from datacenter IPs.
- **No YouTube Data API key is needed for #36.** A key only adds
  `captions.list`, which can say whether a public video has tracks but can't
  fetch them. It's worth having later to answer "does this meeting have YouTube
  captions we can't get?" (see below).

## What a Worker could reach

The prototype ran on the production Worker (Cloudflare colo IAD) for two videos
from the county channel's feed:

| Video                                          | Archive item found | Caption files                                          | Parsed                | MP3 byte range | Time  |
| ---------------------------------------------- | ------------------ | ------------------------------------------------------ | --------------------- | -------------- | ----- |
| Issues & Updates / Policy Sessions, 2026-12-08 | Yes                | `en.vtt` (1.9 MB, original), `en.asr.srt` (derivative) | 5,580 lines, 3 h 34 m | 206            | 2.6 s |
| Board business meeting, 2026-12-03             | Yes                | none                                                   | n/a                   | 206            | 2.0 s |

Both items were on the Archive within a day (policy session) or a week (business
meeting) of the YouTube upload. Across 2026, every policy session and Issues &
Updates item has `en.vtt` (and usually `es.vtt`); no business meeting does. That
matches [recordings-and-costs.md](recordings-and-costs.md).

The steps the prototype used, all plain `fetch`:

1. `https://archive.org/advancedsearch.php?q=youtube-id:{id}&fl[]=identifier&rows=1&output=json`
2. `https://archive.org/metadata/{identifier}`: files ending `.vtt` or `.srt`,
   and the `.mp3`
3. `https://archive.org/download/{identifier}/{file}`: the caption file, or a
   `Range: bytes=…` request on the MP3

The `.vtt` files are YouTube's automatic captions in its rolling format: each
cue repeats the previous line and adds the next with inline word timings, and 10
ms cues restate the finished line. Keeping each cue's last line with tags
stripped, and dropping repeats, gives clean timestamped lines:

```ts
const rolling = vtt.includes("<c>");
for (const block of vtt.replaceAll("\r", "").split(/\n\n+/u)) {
  const lines = block.split("\n");
  const timing = lines.findIndex((l) => l.includes("-->"));
  if (timing < 0) continue;
  const body = lines
    .slice(timing + 1)
    .map((l) => l.replaceAll(/<[^>]+>/gu, "").trim())
    .filter(Boolean);
  const text = rolling ? (body.at(-1) ?? "") : body.join(" ");
  if (!text || (rolling && text === segments.at(-1)?.text)) continue;
  segments.push({ start: seconds(lines[timing].split(" ")[0]), text });
}
```

The `.asr.srt` files are the Archive's own speech-to-text. Use them only where
there's no `.vtt` (72 older items, per recordings-and-costs.md), labeled
`machine`.

## YouTube's routes and terms

**Data API.**
[`captions.list`](https://developers.google.com/youtube/v3/docs/captions/list)
works with an API key for public videos and costs 50 quota units (of 10,000 a
day).
[`captions.download`](https://developers.google.com/youtube/v3/docs/captions/download)
needs OAuth, and "calling this method requires permission to edit the video's
captions", so it only works on a channel the app's user manages. The API can't
fetch the county's or the district's captions.

The
[Developer Policies](https://developers.google.com/youtube/terms/developer-policies)
also limit what the app may keep from the API: non-authorized API data may be
stored for at most 30 days (III.E.4.d), scraping is banned (III.E.6), and
audiovisual content may not be downloaded or stored (III.E.1.a). Even a
`captions.list` result should be treated as a cache to refresh, not a record.

**Undocumented endpoints.** YouTube's
[Terms of Service](https://www.youtube.com/static?template=terms) forbid
accessing the service "using any automated means (such as robots, botnets or
scrapers)" without written permission, and downloading content unless "expressly
authorized by the Service". `timedtext` and the player API are neither. From a
cloud machine `timedtext` already returns an empty 200, and watch pages
redirect.

**Audio.** For the same reason the app can't fetch audio from YouTube to run
Whisper on. Audio has to come from somewhere else: the Archive mirror, or the
body's own host.

## The bodies' own media hosts

From [initial-body-sources.md](initial-body-sources.md) and
[recordings-and-costs.md](recordings-and-costs.md):

- **Clackamas County**: meeting pages embed or link YouTube. Pre-2020 audio is
  on `docs.clackamas.us/archive/mp3/…`. The county's one re-hosted video
  (2021-06-10) is gone. No caption files.
- **Happy Valley**: Zoom cloud recordings, each with Zoom's own WebVTT
  transcript (`/rec/play/vtt?type=transcript`). Whether a Worker can fetch it
  without a browser session is still open; that belongs to #45.
- **NCSD**: YouTube only. BoardBook holds no media and the district's Cablecast
  site has no board meetings.

## What it means for #36

Build the caption import on the Archive for Clackamas: match each meeting's
YouTube ID to its `cg_0838` item, store the parsed lines as a
`platform_captions` transcript, and keep the Archive URL as the source. Re-check
items without captions on later runs, since uploads can lag a week. Run Whisper
on the Archive MP3 for meetings that still have none. For NCSD, import
DistrictView's transcripts as a backfill and leave newer meetings without a
transcript until one of the asks above is answered.

## Update: local Mac worker exception

Checked 2026-12-14 for issue #130. The cloud Worker decision above stands:
Cloudflare Workers still do not fetch YouTube captions, call undocumented
endpoints, or run yt-dlp. The automatic pipeline still prefers an Archive MP3
and does not treat a YouTube page as audio a cloud Worker may download.

An admin-enrolled Mac transcription worker is now a deliberate
operator-controlled exception. When the local `worker` engine is selected and a
public YouTube recording has no Archive MP3, an updated worker may fetch that
one video with `yt-dlp` from the Mac's own network connection. The Archive
remains preferred whenever it has an MP3. The worker accepts only a canonical
single-video URL, disables playlist handling, ignores local `yt-dlp`
configuration, supplies no cookies or account credentials, and refuses playlists
and private or members-only content. Temporary audio and partial downloads are
discarded after the job; only transcript text is stored.

This accepts the practical risk that `yt-dlp` and YouTube's delivery can change,
and the terms concern documented above remains a reason not to move the same
fetching into the cloud pipeline. Each admin chooses whether to run a worker on
their own computer. [ADR 0015](../adr/0015-local-worker-youtube-audio.md)
records the decision, Archive preference, capability negotiation for older
workers, and cleanup requirements.

## Open questions

- Do the county's business meeting videos since 2023 have captions on YouTube
  that the Archive volunteer's tool just doesn't copy? `captions.list` with an
  API key would answer it. If they do, the only legitimate way to get them is to
  ask the county.
- Would the district share caption files, or would the Archive volunteer mirror
  its channel?
