import type { SpeakerSheet } from "@pma/db";
import { expect, test, vi } from "vitest";

import { speakerOption } from "../../shared/utils/speaker-option.ts";
import { parseSpeakerForm } from "./speakers.ts";

vi.stubGlobal("speakerOption", speakerOption);

const sheet: SpeakerSheet = {
  artifactId: "artifact_1",
  versionId: "artifact_version_1",
  meetingId: "meeting_1",
  youtubeId: null,
  people: [
    { personId: "person_1", name: "Paul Savas", role: "Commissioner" },
    { personId: null, name: "Lena Ortiz", role: "Budget Manager" },
  ],
  speakers: [1, 2, 3, 4, 5].map((speaker) => ({
    speaker,
    words: 1,
    quotes: [],
    current: null,
    likely: null,
  })),
};

test("reads each kind of choice and skips speakers left alone", () => {
  const { choices, errors } = parseSpeakerForm(
    {
      "who-1": "person_1",
      "who-2": "as:Lena Ortiz",
      "who-3": "commenter",
      // Typed, but nobody was picked.
      "name-4": "Priya Raman",
      "who-4": "",
      "who-5": "none",
      "who-9": "commenter",
    },
    sheet,
  );
  expect(errors).toEqual([]);
  expect(choices).toEqual({
    1: {
      kind: "named",
      personId: "person_1",
      name: "Paul Savas",
      role: "Commissioner",
    },
    2: {
      kind: "named",
      personId: null,
      name: "Lena Ortiz",
      role: "Budget Manager",
    },
    3: { kind: "commenter" },
    5: { kind: "unnamed" },
  });
});

test("someone not listed needs a name and a title", () => {
  expect(
    parseSpeakerForm({ "who-1": "other", "name-1": " Al " }, sheet).errors,
  ).toEqual(["role-1"]);
  expect(parseSpeakerForm({ "who-1": "person_9" }, sheet).errors).toEqual([
    "who-1",
  ]);
});
