/**
 * Decides which meeting each upload on a recording channel is of, from the
 * upload's title and when it was published.
 */

/** One upload in a channel's feed. */
export interface FeedVideo {
  id: string;
  title: string;
  /** UTC instant it was published. */
  published: string;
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
 * Reads a date such as "November 19, 2026" from a title. The month may be
 * shortened ("Sept. 16, 2026") and the comma left out.
 * @param title The title.
 * @returns The date as `YYYY-MM-DD`, or undefined when there is none.
 */
export function dateInTitle(title: string): string | undefined {
  const match = /\b([a-z]{3,9})\.?\s*(\d{1,2}),?\s+(\d{4})\b/iu.exec(title);
  if (match === null) return undefined;
  const [, word = "", day = "", year = ""] = match;
  const month = months.findIndex((m) =>
    m.toLowerCase().startsWith(word.toLowerCase()),
  );
  if (month === -1) return undefined;
  return `${year}-${String(month + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** A meeting to find a recording for. */
export interface RecordedMeeting {
  id: string;
  /** Local date, `YYYY-MM-DD`. */
  date: string;
  /** UTC start instant. */
  start: string;
  /** Its title and agenda item titles, to tell a day's meetings apart. */
  words: string;
  /** Uploads already linked to it. */
  videoIds: readonly string[];
}

/** An upload and the meeting it records. */
export interface RecordingMatch {
  meetingId: string;
  video: FeedVideo;
}

/**
 * The words in a text, for comparing titles.
 * @param text The text.
 * @returns Its words of four letters or more, lower case.
 */
function wordsOf(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z]{4,}/gu));
}

/**
 * Finds the one meeting an upload's title describes better than the others.
 * Words every meeting shares don't count.
 * @param title The upload's title.
 * @param meetings Meetings it could be of.
 * @returns The meeting; undefined when the title doesn't single one out.
 */
function describedMeeting(
  title: string,
  meetings: readonly RecordedMeeting[],
): RecordedMeeting | undefined {
  const inTitle = wordsOf(title);
  const words = meetings.map((m) => wordsOf(m.words));
  const scores = words.map(
    (own) =>
      [...own].filter((w) => inTitle.has(w) && !words.every((o) => o.has(w)))
        .length,
  );
  const best = Math.max(...scores);
  const winners = meetings.filter((_, n) => scores[n] === best);
  return best > 0 && winners.length === 1 ? winners[0] : undefined;
}

/**
 * Matches one day's dated uploads to its meetings. A lone meeting takes them.
 * With several meetings, a title has to single one out, or be the only upload
 * left for the only meeting left: a wrong recording is worse than none.
 * @param videos Uploads whose titles name the day, oldest first.
 * @param meetings The day's meetings.
 * @returns The matches, at most one for each meeting.
 */
function matchDay(
  videos: readonly FeedVideo[],
  meetings: readonly RecordedMeeting[],
): RecordingMatch[] {
  const found = new Map<string, FeedVideo>();
  const unclear: FeedVideo[] = [];
  for (const video of videos) {
    const meeting =
      meetings.length === 1
        ? meetings[0]
        : describedMeeting(video.title, meetings);
    if (meeting === undefined) unclear.push(video);
    else if (!found.has(meeting.id)) found.set(meeting.id, video);
  }
  const left = meetings.filter(
    (m) => !found.has(m.id) && m.videoIds.length === 0,
  );
  const [meeting] = left;
  const [video] = unclear;
  if (left.length === 1 && unclear.length === 1 && meeting && video) {
    found.set(meeting.id, video);
  }
  return [...found].map(([meetingId, v]) => ({ meetingId, video: v }));
}

/**
 * Finds the meeting an undated upload records: the only one that started in
 * the three days before it was published.
 * @param video The upload.
 * @param meetings The body's meetings.
 * @returns The meeting, or undefined when there are none or several.
 */
function undatedMeeting(
  video: FeedVideo,
  meetings: readonly RecordedMeeting[],
): RecordedMeeting | undefined {
  const recent = meetings.filter((m) => {
    const after = Date.parse(video.published) - Date.parse(m.start);
    return after >= 0 && after <= UNDATED_WINDOW_MS;
  });
  return recent.length === 1 ? recent[0] : undefined;
}

/**
 * Matches a channel's uploads to a body's meetings. An upload counts when its
 * title contains `titleIncludes` (any case). One whose title names a date goes
 * to a meeting on that local date; an undated one goes to the only meeting in
 * the three days before it was published. Dated titles win, then the earliest.
 * @param videos The channel's uploads.
 * @param meetings The body's meetings, with those that have a recording.
 * @param titleIncludes Text every recording's title contains.
 * @returns A match for each meeting without a recording that has one.
 */
export function matchRecordings(
  videos: readonly FeedVideo[],
  meetings: readonly RecordedMeeting[],
  titleIncludes: string,
): RecordingMatch[] {
  const linked = new Set(meetings.flatMap((m) => m.videoIds));
  const candidates = videos
    .filter(
      (v) =>
        v.title.toLowerCase().includes(titleIncludes.toLowerCase()) &&
        !linked.has(v.id),
    )
    .toSorted((a, b) => Date.parse(a.published) - Date.parse(b.published));
  const dated = [...new Set(meetings.map((m) => m.date))].flatMap((date) =>
    matchDay(
      candidates.filter((v) => dateInTitle(v.title) === date),
      meetings.filter((m) => m.date === date),
    ),
  );
  const undated = candidates
    .filter((v) => dateInTitle(v.title) === undefined)
    .flatMap((video) => {
      const meeting = undatedMeeting(video, meetings);
      return meeting ? [{ meetingId: meeting.id, video }] : [];
    });
  const matches = new Map<string, RecordingMatch>();
  for (const match of [...dated, ...undated]) {
    if (!matches.has(match.meetingId)) matches.set(match.meetingId, match);
  }
  return [...matches.values()].filter(({ meetingId }) =>
    meetings.some((m) => m.id === meetingId && m.videoIds.length === 0),
  );
}
