/**
 * For meetings without a recording, match recent uploads from the body's
 * YouTube channel, or from a playlist when the channel posts too much else.
 * Read its public Atom feed (no API key) through polite fetch and link each
 * match as a video artifact. Video is never stored.
 *
 * A feed holds 15 videos: a channel's newest, or a playlist's first. A playlist
 * that adds new videos at its end stops showing them once it has more than 15.
 */
// cspell:ignore videoid
import {
  addLinkedVideo,
  listRecordingCandidates,
  listRecordingChannels,
  localDate,
  markChannelChecked,
  type Db,
  type RecordingChannel,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { matchRecordings, type FeedVideo } from "./recording-match.ts";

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

/**
 * The feed URL for a channel or playlist.
 * @param channelId The channel's ID, `UC…`, or the playlist's, `PL…`.
 * @returns The Atom feed's URL.
 */
export function feedUrl(channelId: string): string {
  const kind = channelId.startsWith("PL") ? "playlist_id" : "channel_id";
  return `https://www.youtube.com/feeds/videos.xml?${kind}=${channelId}`;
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
 * Parses a channel's or playlist's Atom feed.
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
  const meetings = await listRecordingCandidates(
    deps.db,
    channel.bodyId,
    new Date(now.getTime() - channel.lookbackDays * DAY_MS).toISOString(),
    now.toISOString(),
  );
  if (meetings.every((m) => m.videoIds.length > 0)) return 0;
  const response = await deps.fetch(feedUrl(channel.channelId));
  if (!response.ok) throw new Error(`feed answered ${response.status}`);
  const videos = parseFeed(await response.text());
  const matches = matchRecordings(
    videos,
    meetings.map((m) => ({
      id: m.id,
      date: localDate(m.startAt, m.timeZone),
      start: m.startAt,
      words: [m.title, m.location, ...m.agendaTitles].join(" "),
      videoIds: m.videoIds,
    })),
    channel.titleIncludes,
  );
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
