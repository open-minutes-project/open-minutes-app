/**
 * Recording channels: matching a body's recent uploads on its YouTube channel
 * to its meetings, for platforms that link only to the channel (BoardBook,
 * for one). Reads the channel's public Atom feed (the 15 newest uploads, no
 * API key) through the polite fetch, and links each match as the meeting's
 * `video` artifact. Video is never stored.
 */
// cspell:ignore videoid
import {
  addLinkedVideo,
  listBodyMeetingsWithoutVideo,
  listRecordingChannels,
  localDate,
  markChannelChecked,
  type Db,
  type RecordingChannel,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

/** One upload in a channel's feed. */
export interface FeedVideo {
  id: string;
  title: string;
  /** UTC instant it was published. */
  published: string;
}

/** What the step runs against. */
export interface RecordingsDeps {
  db: Db;
  fetch: PluginFetch;
  now?: () => Date;
}

/** What one run did. */
export interface RecordingsSummary {
  channels: number;
  linked: number;
  failed: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long after a meeting starts an undated upload may still be it. */
const UNDATED_WINDOW_MS = 3 * DAY_MS;
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * The feed URL for a channel.
 * @param channelId The channel ID, `UC…`.
 * @returns The Atom feed's URL.
 */
export function feedUrl(channelId: string): string {
  return `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
}

/**
 * Decodes the XML entities a feed's text uses.
 * @param text Element text.
 * @returns Plain text.
 */
function xmlText(text: string): string {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
    .trim();
}

/**
 * Parses a channel's Atom feed.
 * @param xml The feed.
 * @returns Its uploads, in feed order.
 */
export function parseFeed(xml: string): FeedVideo[] {
  if (!/<feed[\s>]/u.test(xml)) throw new Error("not a YouTube Atom feed");
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gu)].map(([, entry]) => {
    const field = (tag: string): string =>
      xmlText(
        new RegExp(`<${tag}>([^<]*)</${tag}>`, "u").exec(entry ?? "")?.[1] ??
          "",
      );
    const video = {
      id: field("yt:videoId"),
      title: field("title"),
      published: field("published"),
    };
    if (
      !/^[\w-]{11}$/u.test(video.id) ||
      Number.isNaN(Date.parse(video.published))
    ) {
      throw new Error(`unreadable feed entry: ${JSON.stringify(video)}`);
    }
    return video;
  });
}

/**
 * Reads a date such as "November 19, 2026" (comma optional) from a title.
 * @param title The title.
 * @returns The date as `YYYY-MM-DD`, or undefined when there is none.
 */
export function dateInTitle(title: string): string | undefined {
  const match = new RegExp(
    `(${months.join("|")}) (\\d{1,2}),? (\\d{4})`,
    "u",
  ).exec(title);
  if (match === null) return undefined;
  const [, month = "", day = "", year = ""] = match;
  const mm = String(months.indexOf(month) + 1).padStart(2, "0");
  return `${year}-${mm}-${day.padStart(2, "0")}`;
}

/**
 * Picks one meeting's recording from a channel's uploads. An upload matches
 * when its title contains `titleIncludes` (any case) and either names the
 * meeting's local date, or names no date and was published within three days
 * after the meeting started. Dated titles win; among undated ones, the
 * earliest.
 * @param videos The channel's uploads.
 * @param meeting The meeting's local date and UTC start.
 * @param meeting.date Local date, `YYYY-MM-DD`.
 * @param meeting.start UTC start instant.
 * @param titleIncludes Text every recording's title contains.
 * @returns The upload, or undefined.
 */
export function matchVideo(
  videos: readonly FeedVideo[],
  meeting: { date: string; start: string },
  titleIncludes: string,
): FeedVideo | undefined {
  const needle = titleIncludes.toLowerCase();
  const candidates = videos.filter((v) =>
    v.title.toLowerCase().includes(needle),
  );
  const dated = candidates.find((v) => dateInTitle(v.title) === meeting.date);
  if (dated !== undefined) return dated;
  const start = Date.parse(meeting.start);
  return candidates
    .filter((v) => {
      const published = Date.parse(v.published);
      return (
        dateInTitle(v.title) === undefined &&
        published >= start &&
        published - start <= UNDATED_WINDOW_MS
      );
    })
    .toSorted((a, b) => Date.parse(a.published) - Date.parse(b.published))[0];
}

/**
 * Checks one channel: links any recent meeting's recording found in its feed.
 * @param deps What it runs against.
 * @param channel The channel.
 * @param now The current time.
 * @returns How many recordings it linked.
 */
async function checkChannel(
  deps: RecordingsDeps,
  channel: RecordingChannel,
  now: Date,
): Promise<number> {
  const meetings = await listBodyMeetingsWithoutVideo(
    deps.db,
    channel.bodyId,
    new Date(now.getTime() - channel.lookbackDays * DAY_MS).toISOString(),
    now.toISOString(),
  );
  if (meetings.length === 0) return 0;
  const response = await deps.fetch(feedUrl(channel.channelId));
  if (!response.ok) throw new Error(`feed answered ${response.status}`);
  const videos = parseFeed(await response.text());
  const matches = meetings.flatMap((m) => {
    const date = localDate(m.startAt, m.timeZone);
    const video = matchVideo(
      videos,
      { date, start: m.startAt },
      channel.titleIncludes,
    );
    return video ? [{ meetingId: m.id, video }] : [];
  });
  const added = await Promise.all(
    matches.map(({ meetingId, video }) =>
      addLinkedVideo(
        deps.db,
        meetingId,
        {
          youtubeId: video.id,
          title: video.title,
          published: video.published,
          via: "recording-channel",
        },
        now,
      ),
    ),
  );
  return added.filter(Boolean).length;
}

/**
 * Checks every enabled channel, one at a time. A failing channel is recorded
 * on its row and doesn't stop the others.
 * @param deps What it runs against.
 * @returns Counts for the log.
 */
export async function runRecordingChannels(
  deps: RecordingsDeps,
): Promise<RecordingsSummary> {
  const now = deps.now?.() ?? new Date();
  const summary: RecordingsSummary = { channels: 0, linked: 0, failed: 0 };
  for (const channel of await listRecordingChannels(deps.db)) {
    summary.channels += 1;
    try {
      // oxlint-disable-next-line no-await-in-loop -- one feed at a time is polite
      summary.linked += await checkChannel(deps, channel, now);
      // oxlint-disable-next-line no-await-in-loop -- see above
      await markChannelChecked(deps.db, channel.id, now, null);
    } catch (error) {
      summary.failed += 1;
      // oxlint-disable-next-line no-await-in-loop -- see above
      await markChannelChecked(deps.db, channel.id, now, String(error));
    }
  }
  return summary;
}
