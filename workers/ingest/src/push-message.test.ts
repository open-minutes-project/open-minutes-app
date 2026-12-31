import type { BodyNotice, NoticeMeeting } from "@pma/db";
import { expect, it } from "vitest";

import { newsNote, NEWS_PATH } from "./push-message.ts";

const meeting = (id: string): NoticeMeeting => ({
  id,
  title: "Regular Meeting",
  displayTitle: "Regular Meeting",
  startAt: "2027-02-01T02:00:00.000Z",
  startTimeUnknown: false,
  timeZone: "America/Los_Angeles",
});

const notice = (
  name: string,
  news: Partial<Pick<BodyNotice, "meetings" | "documents">>,
): BodyNotice => ({
  body: { id: name, name, place: "Happy Valley" },
  meetings: [],
  documents: [],
  ...news,
});

it("names the body and what it posted, and opens the meeting", () => {
  const agenda = { type: "agenda", meeting: meeting("m1") } as const;
  expect(newsNote([notice("City Council", { documents: [agenda] })])).toEqual({
    title: "City Council, Happy Valley",
    body: "Posted an agenda",
    path: "/meetings/m1",
  });
});

it("joins everything one body did", () => {
  const news = notice("City Council", {
    meetings: [meeting("m1"), meeting("m2")],
    documents: [
      { type: "agenda", meeting: meeting("m1") },
      { type: "agenda", meeting: meeting("m2") },
      { type: "minutes", meeting: meeting("m3") },
    ],
  });
  expect(newsNote([news])).toMatchObject({
    body: "Listed meetings, and posted agendas and minutes",
    path: NEWS_PATH,
  });
});

it("counts a joint meeting once, and lists a few bodies at most", () => {
  const joint = { meetings: [meeting("m1")] };
  expect(
    newsNote([notice("Council", joint), notice("Commission", joint)]),
  ).toMatchObject({ title: "Council, Happy Valley", path: "/meetings/m1" });

  const many = ["A", "B", "C", "D"].map((name) =>
    notice(name, { meetings: [meeting(name)] }),
  );
  expect(newsNote(many)).toEqual({
    title: "News from 4 of your favorites",
    body: "A, Happy Valley; B, Happy Valley; C, Happy Valley; and 1 more",
    path: NEWS_PATH,
  });
  expect(newsNote([])).toBeNull();
});
