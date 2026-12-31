import type { FeedArtifact, FeedMeeting } from "@pma/db";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { describe, expect, test } from "vitest";

import { buildNewsFeed, escapeXml } from "./rss.ts";

const bcc = {
  name: "Board of County Commissioners",
  place: "Clackamas County",
};

const meeting: FeedMeeting = {
  id: "meeting_1",
  title: "Business Meeting",
  displayTitle: "Business Meeting",
  status: "scheduled",
  startAt: "2026-12-03T18:00:00Z",
  startTimeUnknown: false,
  endAt: null,
  timeZone: "America/Los_Angeles",
  location: null,
  closed: false,
  rescheduledTo: null,
  bodies: [
    bcc,
    { name: "WES Board of Directors", place: "Water Environment Services" },
  ],
  createdAt: "2026-11-20T00:00:00Z",
  updatedAt: "2026-11-20T00:00:00Z",
};

const minutes: FeedArtifact = {
  id: "artifact_1",
  type: "minutes",
  title: "Draft minutes & notes",
  createdAt: "2026-12-05T00:00:00Z",
  meeting: { ...meeting, body: bcc },
};

const options = {
  title: "Board of County Commissioners, Clackamas County",
  description: "New meetings and records.",
  link: "https://meetings.example.org/bodies/body_1/bcc",
  self: "https://meetings.example.org/bodies/body_1/feed.xml",
  meetingUrl: (m: { id: string }) =>
    `https://meetings.example.org/meetings/${m.id}`,
};

describe("buildNewsFeed", () => {
  const xml = buildNewsFeed(
    { meetings: [meeting], artifacts: [minutes] },
    options,
  );

  test("gives only the date when no start time is known", () => {
    const unknown = { ...meeting, startTimeUnknown: true };
    const text = buildNewsFeed({ meetings: [unknown], artifacts: [] }, options);
    expect(text).toContain("Thursday, December 3, 2026.");
    expect(text).not.toContain("10:00");
  });

  test("is well-formed RSS 2.0", () => {
    expect(XMLValidator.validate(xml)).toBe(true);
    const parsed = new XMLParser({ ignoreAttributes: false }).parse(xml);
    expect(parsed.rss["@_version"]).toBe("2.0");
    expect(parsed.rss.channel["atom:link"]["@_href"]).toBe(options.self);
  });

  test("lists new artifacts and meetings, newest first", () => {
    const { item } = new XMLParser().parse(xml).rss.channel;
    expect(item).toEqual([
      {
        title:
          "Minutes posted: Business Meeting, Board of County Commissioners, Clackamas County, Thursday, December 3, 2026 at 10:00 AM PST",
        link: "https://meetings.example.org/meetings/meeting_1",
        guid: "artifact_1",
        pubDate: "Sat, 05 Dec 2026 00:00:00 GMT",
        description: "Minutes for Business Meeting (Draft minutes & notes).",
      },
      {
        title:
          "Business Meeting, Board of County Commissioners, Clackamas County, Thursday, December 3, 2026 at 10:00 AM PST",
        link: "https://meetings.example.org/meetings/meeting_1",
        guid: "meeting_1",
        pubDate: "Fri, 20 Nov 2026 00:00:00 GMT",
        description:
          "Board of County Commissioners, Clackamas County; WES Board of Directors, Water Environment Services, Thursday, December 3, 2026 at 10:00 AM PST.",
      },
    ]);
  });
});

describe("buildNewsFeed items", () => {
  test("flags cancelled meetings", () => {
    const cancelled = buildNewsFeed(
      { meetings: [{ ...meeting, status: "cancelled" }], artifacts: [] },
      options,
    );
    expect(cancelled).toContain("<title>Cancelled: Business Meeting");
  });

  test("leaves out a label that only repeats the type", () => {
    const agenda = buildNewsFeed(
      {
        meetings: [],
        artifacts: [{ ...minutes, type: "agenda", title: "Agenda" }],
      },
      options,
    );
    expect(agenda).toContain(
      "<description>Agenda for Business Meeting.</description>",
    );
  });

  test("keeps the newest items up to the limit", () => {
    const many = buildNewsFeed(
      { meetings: [meeting], artifacts: [minutes] },
      { ...options, limit: 1 },
    );
    expect(many.match(/<item>/gu)).toHaveLength(1);
  });
});

describe("escapeXml", () => {
  test("escapes markup characters", () => {
    expect(escapeXml(`<a href="x">Tom & Jerry's</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&apos;s&lt;/a&gt;",
    );
  });
});
