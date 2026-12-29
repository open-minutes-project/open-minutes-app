import { expect, test } from "vitest";

import {
  meetingDownloads,
  downloadMeetingIds,
  meetingsPerDownload,
  newTypeId,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

test("the index partitions each UTC year exactly once and detects stale parts", async ({
  onTestFinished,
}) => {
  const { db, dispose } = await createTestDatabase();
  onTestFinished(dispose);
  const ids = Array.from({ length: meetingsPerDownload + 1 }, () =>
    newTypeId("meeting"),
  ).toSorted();
  await db
    .insertInto("meeting")
    .values(
      ids.map((id) => ({
        id,
        title: "Session",
        start_at: "2037-01-01T03:00:00Z",
        time_zone: "America/Los_Angeles",
      })),
    )
    .execute();
  const parts = (await meetingDownloads(db)).filter((p) => p.year === "2037");
  expect(parts.map((p) => p.count)).toEqual([meetingsPerDownload, 1]);
  const files = await Promise.all(parts.map((p) => downloadMeetingIds(db, p)));
  expect(files.flat()).toEqual(ids);
  await db.deleteFrom("meeting").where("id", "=", ids[1]!).execute();
  expect(await downloadMeetingIds(db, parts[0]!)).toBeNull();
}, 30_000);
