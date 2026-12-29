import { expect, it } from "vitest";

import { publicSpeakerLabels, publicTurns } from "./public-speakers";

it("keeps attribution version-specific and never treats a commenter label as a name", () => {
  const labels = publicSpeakerLabels([
    { speaker: 1, name: "Lee", role: "Chair", status: "likely" },
    { speaker: 2, name: "Public commenter 1", role: null, status: "commenter" },
  ]);
  const turns = [
    { speaker: 1, start: 0, text: "First." },
    { speaker: 2, start: 200, text: "Second." },
    { speaker: 3, start: 300, text: "Third." },
  ];
  expect(publicTurns(turns, labels)?.map((t) => t.attribution)).toEqual([
    { speaker: 1, name: "Lee", role: "Chair", status: "likely" },
    { speaker: 2, name: null, role: null, status: "commenter" },
    null,
  ]);
  expect(
    publicTurns(turns, publicSpeakerLabels([]))?.[0]?.attribution,
  ).toBeNull();
  expect(publicTurns(undefined, labels)).toBeUndefined();
});
