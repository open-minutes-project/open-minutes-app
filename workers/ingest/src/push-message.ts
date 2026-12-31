/** The words of a browser notification about someone's favorites. */
import type { BodyNotice, NoticeDocument } from "@pma/db";

/** What the service worker (`apps/web/public/notifications.js`) shows. */
export interface PushNote {
  title: string;
  body: string;
  /** A path on this site. */
  path: string;
}

/** Where a notification about several meetings leads. */
export const NEWS_PATH = "/favorites/new";

/** Most bodies named in one notification. */
const NAMED = 3;

const words: Record<NoticeDocument["type"], [one: string, many: string]> = {
  agenda: ["an agenda", "agendas"],
  packet: ["an agenda packet", "agenda packets"],
  minutes: ["minutes", "minutes"],
};

/**
 * Leaves out what an earlier body already announced, so that a joint meeting
 * of two favorites counts once.
 * @param notices What's new, by body.
 * @returns The bodies that still have news.
 */
function once(notices: readonly BodyNotice[]): BodyNotice[] {
  const seen = new Set<string>();
  const isNew = (key: string) => !seen.has(key) && seen.add(key);
  return notices
    .map(({ body, meetings, documents }) => ({
      body,
      meetings: meetings.filter((m) => isNew(`meeting ${m.id}`)),
      documents: documents.filter((d) => isNew(`${d.type} ${d.meeting.id}`)),
    }))
    .filter((n) => n.meetings.length + n.documents.length > 0);
}

/**
 * Says what kinds of records are new.
 * @param notices What's new, by body.
 * @returns Such as "Listed a meeting and posted an agenda".
 */
function kinds(notices: readonly BodyNotice[]): string {
  const list = new Intl.ListFormat("en", { type: "conjunction" });
  const documents = notices.flatMap((n) => n.documents);
  const posted = (["agenda", "packet", "minutes"] as const).flatMap((type) => {
    const { length } = documents.filter((d) => d.type === type);
    return length === 0 ? [] : [words[type][length === 1 ? 0 : 1]];
  });
  const { length } = notices.flatMap((n) => n.meetings);
  const parts = [
    ...(length > 0
      ? [`listed ${length === 1 ? "a meeting" : "meetings"}`]
      : []),
    ...(posted.length > 0 ? [`posted ${list.format(posted)}`] : []),
  ];
  const text = parts.join(
    parts.length > 1 && posted.length > 1 ? ", and " : " and ",
  );
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Names a body with its place, since many places have a "City Council".
 * @param notice Its news.
 * @param notice.body The body.
 * @returns Such as "City Council, City of Portland".
 */
function nameOf({ body }: BodyNotice): string {
  return `${body.name}, ${body.place}`;
}

/**
 * Writes one notification about everything that's new for a person. It names
 * public bodies and kinds of records, and never the person.
 * @param news What's new, by body.
 * @returns The notification; null when nothing is.
 */
export function newsNote(news: readonly BodyNotice[]): PushNote | null {
  const notices = once(news);
  const [first] = notices;
  if (!first) return null;
  const meetings = new Set(
    notices.flatMap((n) => [
      ...n.meetings.map((m) => m.id),
      ...n.documents.map((d) => d.meeting.id),
    ]),
  );
  const [only] = meetings;
  const path = meetings.size === 1 ? `/meetings/${only}` : NEWS_PATH;
  if (notices.length === 1) {
    return { title: nameOf(first), body: kinds(notices), path };
  }
  const names = notices.slice(0, NAMED).map((n) => nameOf(n));
  const more = notices.length - names.length;
  return {
    title: `News from ${notices.length} of your favorites`,
    body: names.join("; ") + (more > 0 ? `; and ${more} more` : ""),
    path,
  };
}

/** What "Send a test" sends. */
export const TEST_NOTE: PushNote = {
  title: "Notifications are on",
  body: "You'll hear here when your favorites post something.",
  path: "/favorites",
};
