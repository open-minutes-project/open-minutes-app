/**
 * RSS 2.0 feed of what's new for a body: meetings as they're
 * announced, and agendas, packets, minutes and recordings as they're found.
 */
import {
  bodyInPlace,
  meetingFullName,
  type FeedArtifact,
  type FeedMeeting,
} from "@pma/db";

import { readableDateTime } from "./time-zone.ts";

type MeetingLink = Pick<FeedMeeting, "id" | "title" | "startAt" | "timeZone">;

export interface NewsOptions {
  /** Channel title. */
  title: string;
  /** A line about the feed. */
  description: string;
  /** Absolute URL of the body's page. */
  link: string;
  /** Absolute URL of this feed. */
  self: string;
  /** Absolute URL of a meeting's page. */
  meetingUrl: (meeting: MeetingLink) => string;
  /** How many items to keep; defaults to 50. */
  limit?: number;
}

interface Item {
  title: string;
  link: string;
  guid: string;
  /** UTC ISO 8601. */
  date: string;
  description: string;
}

const artifactNames: Record<string, string> = {
  agenda: "Agenda",
  packet: "Agenda packet",
  minutes: "Minutes",
  video: "Video recording",
  audio: "Audio recording",
  transcript: "Transcript",
};

/**
 * Escapes text for XML character data and attribute values.
 * @param value Plain text.
 * @returns The escaped text.
 */
export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * The item announcing a meeting, saying when it is and whether it changed.
 * @param meeting The meeting.
 * @param options Feed options, for links.
 * @returns The item.
 */
function meetingItem(meeting: FeedMeeting, options: NewsOptions): Item {
  const when = readableDateTime(
    meeting.startAt,
    meeting.timeZone,
    meeting.startTimeUnknown,
  );
  const prefix =
    meeting.status === "cancelled"
      ? "Cancelled: "
      : meeting.status === "rescheduled"
        ? "Rescheduled: "
        : "";
  const lines = [
    `${meeting.bodies.map((b) => bodyInPlace(b)).join("; ")}, ${when}.`,
  ];
  if (meeting.location) lines.push(`Location: ${meeting.location}.`);
  if (meeting.closed) lines.push("Executive session, closed to the public.");
  return {
    title: `${prefix}${meetingFullName(meeting.displayTitle, meeting.bodies[0])}, ${when}`,
    link: options.meetingUrl(meeting),
    guid: meeting.id,
    date: meeting.createdAt,
    description: lines.join(" "),
  };
}

/**
 * The item announcing an artifact found for a meeting.
 * @param artifact The artifact.
 * @param options Feed options, for links.
 * @returns The item.
 */
function artifactItem(artifact: FeedArtifact, options: NewsOptions): Item {
  const { meeting } = artifact;
  const when = readableDateTime(
    meeting.startAt,
    meeting.timeZone,
    meeting.startTimeUnknown,
  );
  const name = artifactNames[artifact.type] ?? artifact.type;
  return {
    title: `${name} posted: ${meetingFullName(meeting.displayTitle, meeting.body)}, ${when}`,
    link: options.meetingUrl(meeting),
    guid: artifact.id,
    date: artifact.createdAt,
    description: describeArtifact(artifact, name),
  };
}

/**
 * Describes an artifact, adding the publisher's label when it says more than
 * the type does.
 * @param artifact The artifact.
 * @param name Its type's name, such as `"Minutes"`.
 * @returns Such as `"Minutes for Business Meeting (Draft minutes)."`.
 */
function describeArtifact(artifact: FeedArtifact, name: string): string {
  const label = artifact.title?.trim();
  const plain = [name, artifact.type].map((n) => n.toLowerCase());
  return label && !plain.includes(label.toLowerCase())
    ? `${name} for ${artifact.meeting.displayTitle} (${label}).`
    : `${name} for ${artifact.meeting.displayTitle}.`;
}

/**
 * Renders one item.
 * @param item The item.
 * @returns `<item>` XML.
 */
function renderItem(item: Item): string {
  return [
    "    <item>",
    `      <title>${escapeXml(item.title)}</title>`,
    `      <link>${escapeXml(item.link)}</link>`,
    `      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>`,
    `      <pubDate>${new Date(item.date).toUTCString()}</pubDate>`,
    `      <description>${escapeXml(item.description)}</description>`,
    "    </item>",
  ].join("\n");
}

/**
 * Builds an RSS 2.0 feed of new meetings and newly found artifacts, newest
 * first. Item GUIDs are record IDs, so readers announce each once.
 * @param news Recently added meetings and artifacts.
 * @param news.meetings Meetings, in any order.
 * @param news.artifacts Artifacts, in any order.
 * @param options Channel details and links.
 * @returns The feed XML.
 */
export function buildNewsFeed(
  news: { meetings: FeedMeeting[]; artifacts: FeedArtifact[] },
  options: NewsOptions,
): string {
  const items = [
    ...news.meetings.map((m) => meetingItem(m, options)),
    ...news.artifacts.map((a) => artifactItem(a, options)),
  ]
    .toSorted(
      (a, b) => b.date.localeCompare(a.date) || a.guid.localeCompare(b.guid),
    )
    .slice(0, options.limit ?? 50);
  const updated = items[0]?.date;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(options.title)}</title>`,
    `    <link>${escapeXml(options.link)}</link>`,
    `    <description>${escapeXml(options.description)}</description>`,
    "    <language>en-us</language>",
    `    <atom:link href="${escapeXml(options.self)}" rel="self" type="application/rss+xml"/>`,
    ...(updated
      ? [
          `    <lastBuildDate>${new Date(updated).toUTCString()}</lastBuildDate>`,
        ]
      : []),
    "    <ttl>360</ttl>",
    ...items.map((item) => renderItem(item)),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
