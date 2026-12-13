# Recording volume, transcription cost, and the monthly budget

<!-- cspell:ignore Czbqv zayd -->

Research for issues #9 and #10. The cost table and the answered open question
are in [PLAN.md](../../PLAN.md#cost-estimate).

Checked 2026-12-12 from a cloud machine. Pricing is from Cloudflare's docs as
published that day; each figure links its page.

## Summary

- The initial bodies record about **245 hours a year (about 20 hours a month)**:
  Clackamas County 170, Happy Valley about 55, and NCSD about 21.
- About **180 of those hours already have a transcript**: YouTube captions
  copied to the Internet Archive (Clackamas), YouTube automatic captions (NCSD),
  and Zoom's own audio transcript (Happy Valley City Council). The rest, about
  **65 hours a year (5 a month)**, is mostly Clackamas County Board business
  meetings, which have had no captions since 2023.
- Workers AI Whisper costs **$0.000513 per audio minute**
  (`whisper-large-v3-turbo`), about **3 cents an hour**. Transcribing every hour
  of every meeting would cost about $0.62 a month at list price, and it fits
  inside Workers AI's free daily allocation, so the real cost is **$0**.
- A one-time backfill of the archive is about **1,800 hours**, of which about
  **280 hours** have no transcript anywhere. Whisper on those 280 hours costs
  about **$9** at list price, or $0 if paced over about 80 days within the free
  allocation. Whispering the whole archive would cost about $55.
- **Recommendation: speech-to-text fits the budget easily.** Use existing
  transcripts first, as PLAN.md says, and run Whisper on everything that has
  none. Transcription is no longer the cost risk; storage of cached documents is
  the biggest variable line, and it's still under $1 a month.
- The monthly total is about **$5.60**, against the $25 cap.

## Recording hours

### Clackamas County

Source: the Internet Archive's mirror of the county YouTube channel, collection
[`cg_0838`](https://archive.org/details/cg_0838). Each item's `runtime` field
gives the length, and its file list shows whether captions were copied. Counted
with the
[advanced search API](https://archive.org/advancedsearch.php?q=collection:cg_0838&fl[]=identifier&fl[]=title&fl[]=date&fl[]=runtime&rows=5000&output=json)
and each item's `/metadata/{identifier}/files`. Dates are Archive item dates,
which follow the meeting by a few days.

Only bodies in scope are counted (see [LOCAL_BODIES.md](../../LOCAL_BODIES.md)):
Board business meetings, issues and policy sessions, Board land use hearings,
C4, the C4 Metro Subcommittee, and the NCPRD Board. Hearings officer hearings,
the county Planning Commission, advisory committees and promotional videos are
left out.

**12 months, 2025-12-01 to 2026-11-30:**

| Meeting type             | Recordings | Hours   | With YouTube captions    |
| ------------------------ | ---------- | ------- | ------------------------ |
| Issues & policy sessions | 37         | 80.5    | 37                       |
| BCC business meetings    | 33         | 47.6    | **0**                    |
| C4                       | 9          | 16.4    | 9                        |
| C4 Metro Subcommittee    | 12         | 16.6    | 11                       |
| NCPRD Board              | 3          | 5.4     | 3                        |
| BCC land use hearings    | 5          | 3.5     | 5                        |
| **Total**                | **99**     | **170** | **65 (about 121 hours)** |

That's about **14 hours a month**, of which about **4 hours** (the business
meetings) have no captions.

**All years, 2014 to 2026-12-12:** 1,088 recordings, **1,616 hours**. 815 have
YouTube captions (English `.vtt`); 273 (406 hours) don't. Of those 273, 72 have
an Archive-generated ASR `.srt` (mostly 2014–2016), which is a machine
transcript in its own right. That leaves **201 recordings, 280 hours**, with no
transcript of any kind:

| Year (item date) | 2015 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 |
| ---------------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| Hours            | 1    | 9    | 22   | 21   | 69   | 62   | 50   | 46   |

- **Board business meetings stopped having captions in January 2023.** Every
  sampled business meeting from 2017 to 2022 has English and Spanish `.vtt`
  files; every one from January 2023 on has none, while policy sessions uploaded
  the same weeks still do. The volunteer's uploads copy whatever YouTube has, so
  the likeliest cause is that YouTube shows no captions on those videos. This
  couldn't be checked on YouTube directly: watch pages redirect for automated
  clients from cloud machines.
- Every in-scope item has an **MP3** in the Archive item (for example 71 MB for
  the 99-minute 2026-08-13 business meeting). That is the audio to transcribe:
  it's fetchable from a Worker, and it avoids downloading from YouTube, which
  PLAN.md rules out.

### North Clackamas School District

Source: the [DistrictView dataset](https://doi.org/10.7910/DVN/ERDATA) (v16,
released 2026-12-08), `meta_districtview.parquet`, filtered to the district's
channel `UCzbqv6ZzSAwdI9zaydC1NuQ`. `duration` is YouTube's video length.

- **12 months, 2025-06-05 to 2026-06-04** (the newest year in the dataset): 18
  board meeting videos, **20.8 hours**, about **1.7 hours a month**. Another 6
  Budget Committee videos (5.1 hours) aren't in scope.
- **All years, 2020-07 to 2026-06:** 138 videos, 181 hours of board meetings.
- DistrictView's transcripts are YouTube's automatic captions. Its
  [codebook](https://dataverse.harvard.edu/api/access/datafile/14077923) says a
  video without captions gets the text `<No transcript available>`; the earlier
  research ([initial-body-sources.md](initial-body-sources.md#recordings)) found
  transcripts for these videos. Treat NCSD as captioned, and check each video
  with the YouTube Data API when the plugin is built.

### City of Happy Valley

Source: the meetings portal's API (City Council meetings, `MeetingTypeId` 22,
2025-12-01 to 2026-11-30), the Zoom links at the end of each meeting's minutes,
and the Zoom recording pages opened in a headless browser.

- The Council met **19 times** in those 12 months. Fifteen recordings from
  2025-12-02 to 2026-11-17 played, from **1 h 35 m to 3 h 08 m, averaging 2 h 04
  m**. That includes 15 to 25 minutes of an idle room before the work session
  starts. So about **40 hours a year, 3.4 a month**. The Urban Renewal Agency
  meets inside a Council recording (the 2026-06-16 recording is titled "City
  Council Regular Meeting & Urban Renewal Agency Meeting").
- **Every Zoom recording checked has an audio transcript.** The player loads a
  WebVTT file from `/rec/play/vtt?type=transcript&fid=…` (80 to 200 KB, with
  timestamps and speaker labels such as "Speaker 1 (Committee)"). This answers
  the open question in
  [initial-body-sources.md](initial-body-sources.md#open-questions): Happy
  Valley's Council doesn't need speech-to-text, as long as the transcript is
  captured before the recording expires.
- The Planning Commission met **9 times**. Its minutes aren't on the portal, so
  no recording links were found. Assumed 1.5 hours each, **about 14 hours a
  year**, and counted as needing Whisper.
- **Retention:** the 2025-12-02 recording still plays (12 months old), and the
  August 2025 links found earlier are gone, so Zoom keeps recordings somewhere
  between 12 and 16 months.
- Only the last year or so survives, and the plugin will capture it going
  forward, so there's nothing older to backfill.

### Totals

| Body               | Hours / year | Already transcribed | Needs Whisper |
| ------------------ | ------------ | ------------------- | ------------- |
| Clackamas County   | 170          | 121                 | 49            |
| Happy Valley       | 54           | 40                  | 14 (assumed)  |
| North Clackamas SD | 21           | 21                  | 0             |
| **Total**          | **245**      | **182**             | **63**        |
| **Per month**      | **20.4**     | **15.2**            | **5.3**       |

## Transcription cost

[Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
(read 2026-12-12):

- Billed in Neurons at **$0.011 per 1,000 Neurons**. Both plans get **10,000
  Neurons a day free**; above that requires Workers Paid.
- `@cf/openai/whisper`: $0.0005 per audio minute (41.14 Neurons).
- `@cf/openai/whisper-large-v3-turbo`: $0.0005 per audio minute in the pricing
  table, $0.000513 on the
  [model page](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/)
  (46.63 Neurons). The better model; it has `vad_filter`, `initial_prompt` and
  timestamped `segments`.
- For comparison, `@cf/deepgram/nova-3` is $0.0052 per minute, ten times more.

The free allocation covers 10,000 ÷ 46.63 ≈ **214 audio minutes a day** (about
107 hours a month) of `whisper-large-v3-turbo`.

| Scenario                                | Minutes / month | List price / month | Neurons / month | Within free allocation? |
| --------------------------------------- | --------------- | ------------------ | --------------- | ----------------------- |
| Uncaptioned hours only (5.3 h)          | 318             | $0.16              | 14,800          | Yes                     |
| Every recorded hour (20.4 h)            | 1,224           | $0.63              | 57,100          | Yes                     |
| Every hour with Deepgram Nova-3 instead | 1,224           | $6.36              | 578,600         | No                      |

The free allocation is per account, so it's shared with anything else that uses
Workers AI later (embeddings for semantic search, for example). Even then,
Whisper at this volume costs well under $1 a month.

### One-time backfill

| Archive                                    | Hours     | Needs Whisper |
| ------------------------------------------ | --------- | ------------- |
| Clackamas County, 2014 to 2026             | 1,616     | 280           |
| NCSD, 2020-07 to 2026-06                   | 181       | 0             |
| Happy Valley (only the last year survives) | 0         | 0             |
| **Total**                                  | **1,797** | **280**       |

- The 280 untranscribed hours are 16,800 minutes: **$8.62** at list price, or
  **$0** if paced at 214 minutes a day (about **79 days**).
- Re-transcribing the whole archive for consistent quality would be 107,800
  minutes, **$55.32** at list price, or about 17 months inside the free
  allocation. Not worth it unless the existing captions prove poor.
- The 72 Clackamas recordings that only have Archive ASR `.srt` files (126
  hours, mostly 2014–2016) can use those as machine transcripts first.

### Practical notes

- Whisper on Workers AI takes the audio in the request, so long meetings have to
  be split into chunks (PLAN.md already says this). A Workflow step per chunk
  fits: fetch a byte range of the MP3, transcribe, store segments, offset their
  timestamps.
- Label all of these by origin (ADR 0004): `platform_captions` for YouTube and
  Zoom, `machine` for Archive ASR and Whisper.

## Cost table

Prices from Cloudflare's docs, read 2026-12-12. Usage estimates are for the
initial bodies after the archive backfill.

| Item                                                                                                                                                 | Est. / month    | Basis                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/)                                                                     | $5.00           | Includes 10 M requests and 30 M CPU ms a month. Static assets are free. Imports for three bodies are a few thousand requests a day.   |
| [D1](https://developers.cloudflare.com/d1/platform/pricing/)                                                                                         | $0              | 5 GB storage, 25 B rows read and 50 M rows written a month are included. Estimate below: under 1 GB for years.                        |
| [R2](https://developers.cloudflare.com/r2/pricing/)                                                                                                  | $0.55–$0.90     | 10 GB free, then $0.0185 / GB-month. About 40 GB after the backfill, growing about 4 GB a year. Operations stay within the free tier. |
| [Workers AI transcription](https://developers.cloudflare.com/workers-ai/platform/pricing/)                                                           | $0              | 5 to 20 hours a month is within the 10,000 Neurons a day free allocation ($0.16–$0.63 at list price).                                 |
| [Queues](https://developers.cloudflare.com/queues/platform/pricing/) and [Workflows](https://developers.cloudflare.com/workflows/reference/pricing/) | $0              | 1 M queue operations and 500,000 Workflow steps a month included.                                                                     |
| [Browser Run](https://developers.cloudflare.com/browser-run/pricing/) (headless browser)                                                             | $0              | 10 browser hours a month included, then $0.09 an hour. Only Zoom transcript capture might need it.                                    |
| [Email sending](https://developers.cloudflare.com/email-service/platform/pricing/)                                                                   | $0              | 3,000 emails a month included, then $0.35 per 1,000 ([email-provider.md](email-provider.md)).                                         |
| **Total**                                                                                                                                            | **about $5.60** | **$25 cap; about $19 of headroom**                                                                                                    |

### D1 growth

D1 bills storage only above 5 GB, and a single database
[can't exceed **10 GB**](https://developers.cloudflare.com/d1/platform/limits/),
a limit that can't be raised. Estimated from the source research (about 3,200
meetings to backfill and about 300 new ones a year, counting Clackamas policy
sessions as one meeting per topic):

| Data                                                        | After backfill    | Per year after    |
| ----------------------------------------------------------- | ----------------- | ----------------- |
| Meetings, agenda items (about 15 per meeting), people       | about 100 MB      | about 10 MB       |
| Artifacts and artifact versions (about 1.3 versions each)   | about 25 MB       | about 3 MB        |
| Import runs, raw payload index, field provenance            | about 20 MB       | about 25 MB       |
| Transcript segments (about 50 KB of text an hour) plus FTS5 | about 300 MB      | about 40 MB       |
| **Total**                                                   | **about 0.45 GB** | **about 0.08 GB** |

So D1 stays inside the included 5 GB, and far from the 10 GB limit, at this
scale. Transcripts are the largest part; if coverage grows to many more bodies,
keep transcript text in R2 and only the search index in D1, or give transcripts
their own database. Import runs grow by schedule rather than by meetings, so
prune old successful runs.

### R2 growth

Measured document sizes:

- Clackamas County: the files linked from a Board business meeting totalled 54
  MB (2025-10-02, 40 files) and 49 MB (2026-11-12, 20 files).
- Happy Valley: eight recent agenda packets ranged from 0.7 MB to 102 MB,
  averaging 45 MB.
- NCSD: six recent agenda packets ranged from 0.08 MB to 10 MB.

That's about **4 GB a year** of new cached documents (mostly Clackamas business
meetings and Happy Valley packets) and roughly **35 GB** for the archive,
assuming older Clackamas packets are about half the size of recent ones. A
version is only stored when the hash changes, so re-imports add little. Caching
Happy Valley's Zoom audio as well (about 30 MB an hour) would add about 1.2 GB a
year. At $0.0185 per GB-month above 10 GB, that's about $0.55 a month after the
backfill and roughly $0.07 more each year.

## When approaching the cap

The order of cuts in PLAN.md still holds, but transcription is now a small line:

1. **Pause transcription** (Whisper jobs) first. This saves at most about $0.63
   a month, and only once the free allocation is used by something else.
2. **Reduce import frequency** next, which cuts Workers requests, CPU and D1
   writes.
3. If storage ever dominates, move old cached documents to R2 Infrequent Access
   ($0.01 per GB-month, with retrieval fees and a 30-day minimum) or stop
   caching documents that are still online at their source.

None of these is close to binding: the estimate is about $5.60 a month, nearly
all of it the Workers Paid subscription. Set a
[Workers spending limit](https://developers.cloudflare.com/workers/platform/spend-management/)
so a runaway import can't run up the bill.

## Open questions

- Do YouTube's copies of Clackamas County Board business meetings since 2023
  have captions? Check with the YouTube Data API (`captions.list`); if they do,
  the Whisper load drops to about 1 hour a month.
- Does the Happy Valley Planning Commission record to Zoom, and are those
  recordings linked anywhere?
- ~~Can a Worker fetch Zoom's transcript `.vtt` without a browser session?~~ Yes
  (checked 2026-12-13, #45). The share page's player reads public JSON:
  `GET {origin}/nws/recording/1.0/play/share-info/{shareId}` gives
  `redirectUrl: "/rec/play/{playId}"`, then
  `GET {origin}/nws/recording/1.0/play/info/{playId}?canPlayFromShare=true&from=share_recording_detail&continueMode=true&componentName=rec-play&originRequestUrl={share URL}`
  gives `transcriptUrl` (`/rec/play/vtt?type=transcript&fid=…`), which serves
  the WebVTT. No cookies, browser or passcode were needed for Happy Valley's
  links. A deleted recording answers `share-info` with `errorCode` 3301 ("This
  recording does not exist."), which link checks use, since the share page
  itself answers 200 either way. Zoom's robots.txt disallows `/rec/*`; the app
  fetches these public records anyway (ADR 0010). Video isn't kept (Hunter,
  2026-12-13), so only the transcript is archived. An August 2025 recording
  still played, so retention is at least 16 months for some recordings.
