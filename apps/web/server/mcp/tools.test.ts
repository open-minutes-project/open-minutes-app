import { newTypeId } from "@pma/db";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { adminTools } from "./server.ts";
import { onePage, type ApiRequest } from "./tool.ts";

const sourceId = newTypeId("source");
const council = newTypeId("body");
const library = newTypeId("body");

const source = {
  id: sourceId,
  editVersion: 4,
  pluginId: "legistar",
  name: "Springfield",
  config: '{"client":"springfield"}',
  enabled: false,
  lookbackDays: 30,
  lookaheadDays: 60,
  alertAfterRuns: 3,
  expectsMeetings: true,
  bodies: [
    { scheme: "legistar", value: "1", bodyId: council, bodyName: "Council" },
    { scheme: "legistar", value: "2", bodyId: library, bodyName: "Library" },
  ],
  titleRules: [{ titleIncludes: "Holiday", bodyId: null }],
};

/**
 * Runs a tool against canned answers.
 * @param name The tool.
 * @param input Its input.
 * @param answers What each path answers with; others answer `{}`.
 * @returns The tool's result and every request it made.
 */
async function run(
  name: string,
  input: unknown,
  answers: Record<string, unknown> = {},
): Promise<{ result: unknown; requests: ApiRequest[] }> {
  const requests: ApiRequest[] = [];
  const tool = adminTools.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  const result = await tool.run(input, (request) => {
    requests.push(request);
    return Promise.resolve(answers[request.path] ?? {});
  });
  return { result, requests };
}

describe("the tool list", () => {
  test("names are unique and every input has a JSON Schema", () => {
    const names = adminTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of adminTools) {
      expect(z.toJSONSchema(tool.input)).toMatchObject({ type: "object" });
    }
  });

  test("an ID can't lead a tool to another path", async () => {
    await expect(
      run("get_source", { id: "source_/../../people" }),
    ).rejects.toThrow("Invalid");
  });
});

const meetingId = newTypeId("meeting");
const passages = Array.from({ length: 120 }, (_, i) => ({
  start: i * 1000,
  text: `Passage ${i}`,
  href: "https://www.youtube.com/watch?v=x",
}));
const transcript = { artifactId: "a", title: "Captions", passages };

describe("transcripts", () => {
  test("a meeting describes its transcripts without their text", async () => {
    const { result } = await run(
      "get_meeting",
      { id: meetingId },
      {
        [`/api/meetings/${meetingId}`]: {
          title: "M",
          transcripts: [transcript],
        },
      },
    );
    expect(result).toMatchObject({
      record: {
        title: "M",
        transcripts: [{ artifactId: "a", title: "Captions", passages: 120 }],
      },
    });
  });

  test("a transcript comes a page at a time", async () => {
    const { result } = await run(
      "get_transcript",
      { meetingId, page: 2 },
      {
        [`/api/meetings/${meetingId}/transcript`]: {
          transcripts: [transcript],
        },
      },
    );
    expect(result).toMatchObject({
      artifactId: "a",
      total: 120,
      pages: 2,
      rows: passages.slice(100).map(({ start, text }) => ({ start, text })),
    });
  });
});

describe("speaker labels", () => {
  test("a redo names one public body", async () => {
    const { requests } = await run("redo_with_speaker_labels", {
      bodyId: council,
    });
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/api/admin/transcription/redo",
        body: { bodyId: council },
      },
    ]);
  });

  test("a redo of a labeled transcript says so", async () => {
    const body = { meetingId: newTypeId("meeting"), again: true };
    const { requests } = await run("redo_with_speaker_labels", body);
    expect(requests).toMatchObject([{ body }]);
  });
});

describe("lists", () => {
  test("links are filtered, then paged", async () => {
    const link = { url: "https://example.org", detail: "x" };
    const { result } = await run(
      "list_problem_links",
      { status: "broken" },
      {
        "/api/admin/links": {
          records: [
            { ...link, status: "broken" },
            { ...link, status: "moved" },
          ],
          press: [],
          archive: {},
        },
      },
    );
    expect(result).toMatchObject({
      records: { total: 1, rows: [{ status: "broken" }] },
    });
  });

  test("a page past the end is empty", () => {
    expect(onePage([1, 2, 3], 2, 3)).toEqual({
      total: 3,
      page: 2,
      pages: 1,
      rows: [],
    });
  });
});

describe("review queue", () => {
  test("leaves out who asked", async () => {
    const { result } = await run(
      "list_review_queue",
      {},
      {
        "/api/review": [
          {
            id: "p",
            reason: "Please",
            proposedBy: { name: "Pat Reader", email: "pat@example.org" },
            requests: [
              { id: "p", body: "Parks Board", requester: "pat@example.org" },
            ],
          },
        ],
      },
    );
    expect(result).toEqual([
      {
        id: "p",
        reason: "Please",
        requests: [{ id: "p", body: "Parks Board" }],
      },
    ]);
  });
});

describe("editing a source", () => {
  const path = `/api/admin/sources/${sourceId}`;

  test("changes only the settings given, against the version it read", async () => {
    const { requests } = await run(
      "update_source",
      { id: sourceId, enabled: true },
      { [path]: source },
    );
    expect(requests[1]).toMatchObject({
      method: "PUT",
      path,
      headers: { "x-source-section": "settings", "if-match": '"4"' },
      body: {
        name: "Springfield",
        enabled: true,
        config: source.config,
        lookbackDays: 30,
      },
    });
  });

  test("replaces and removes mappings, keeping the rest", async () => {
    const { requests } = await run(
      "map_source_bodies",
      {
        id: sourceId,
        add: [
          { scheme: "legistar", value: "2", bodyId: council },
          { scheme: "legistar", value: "3", bodyId: library },
        ],
        remove: [{ scheme: "legistar", value: "1" }],
      },
      { [path]: source },
    );
    expect(requests[1]).toMatchObject({
      headers: { "x-source-section": "mappings" },
      body: {
        enabled: false,
        bodies: [
          { scheme: "legistar", value: "2", bodyId: council },
          { scheme: "legistar", value: "3", bodyId: library },
        ],
        titleRules: [{ titleIncludes: "Holiday", bodyId: "" }],
      },
    });
  });
});

describe("editing a meeting", () => {
  const id = newTypeId("meeting");
  const path = `/api/admin/meetings/${id}`;
  const meeting = {
    title: "Regular Meeting",
    status: "scheduled",
    startAt: "2026-12-04T02:30:00Z",
    endAt: "2026-12-04T04:00:00Z",
    timeZone: "America/Los_Angeles",
    location: "City Hall",
    closed: false,
    url: null,
  };

  test("keeps what isn't given and clears what is null", async () => {
    const { requests } = await run(
      "update_meeting",
      { id, time: "19:00", location: null },
      { [path]: meeting },
    );
    expect(requests[1]?.body).toEqual({
      title: "Regular Meeting",
      status: "scheduled",
      timeZone: "America/Los_Angeles",
      date: "2026-12-03",
      time: "19:00",
      endDate: "2026-12-03",
      endTime: "20:00",
      location: "",
      closed: false,
      url: "",
    });
  });
});
