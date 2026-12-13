import { describe, expect, it } from "vitest";

import { listingSkipReason } from "./listing-skip.ts";
import { mapMeetingBodies, type PlanContext } from "./plan.ts";
import { SkipMeeting } from "./skip.ts";

const board = { scheme: "boardbook:body", value: "1564" };
const committee = { scheme: "boardbook:body", value: "1564:unit:4986" };

const ctx = {
  bodyMap: new Map([["boardbook:body\u00001564", "body_board"]]),
  titleRules: [
    { titleIncludes: "Budget Committee", bodyId: null },
    { titleIncludes: "Joint Session", bodyId: "body_joint" },
  ],
} as unknown as PlanContext;

describe("listed meetings", () => {
  it("are read when a mapped body or a routing rule claims them", () => {
    expect(listingSkipReason(ctx, { bodies: [board] })).toBeUndefined();
    expect(
      listingSkipReason(ctx, { title: "Joint Session", bodies: [committee] }),
    ).toBeUndefined();
    expect(listingSkipReason(ctx, { title: "Anything" })).toBeUndefined();
  });

  it("are skipped unread when no body is mapped or a rule skips them", () => {
    expect(listingSkipReason(ctx, { bodies: [committee] })).toMatch(
      /no body is mapped for boardbook:body "1564:unit:4986"/u,
    );
    expect(
      listingSkipReason(ctx, {
        title: "NCSD budget committee",
        bodies: [board],
      }),
    ).toMatch(/title rule skips/u);
  });
});

describe("meeting bodies", () => {
  it("follow title rules before the source's mappings", () => {
    expect(mapMeetingBodies(ctx, [board], "Board Meeting")).toEqual([
      "body_board",
    ]);
    expect(mapMeetingBodies(ctx, [board], "Joint Session")).toEqual([
      "body_joint",
    ]);
    expect(() =>
      mapMeetingBodies(ctx, [board], "Budget Committee Meeting"),
    ).toThrow(SkipMeeting);
  });
});
