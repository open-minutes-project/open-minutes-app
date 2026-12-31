import { expect, test } from "vitest";

import { suggestionLimits } from "./proposals.ts";

test.each([
  ["reader", { perDay: 10, waiting: 10 }],
  ["contributor", { perDay: 50, waiting: 25 }],
])("a %s may send so many suggestions", (role, limits) => {
  expect(suggestionLimits({ role, suspendedAt: null })).toEqual(limits);
});
