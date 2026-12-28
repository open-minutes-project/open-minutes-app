/** Admin MCP tools for transcribing recordings. */
import { z } from "zod";

import { defineTool, typeId } from "./tool.ts";

/** Transcribing a meeting, and redoing transcripts with speaker labels. */
export const transcriptionTools = [
  defineTool({
    name: "transcribe_meeting",
    title: "Transcribe a meeting",
    description:
      "Queues a transcription of one meeting's recording. get_editable_fields says whether it's eligible.",
    effect: "write",
    input: z.object({ meetingId: typeId("meeting") }),
    run: ({ meetingId }, api) =>
      api({
        method: "POST",
        path: `/api/admin/meetings/${meetingId}/transcription`,
      }),
  }),
  defineTool({
    name: "list_unlabeled_transcripts",
    title: "Transcripts without speaker labels",
    description:
      "The public bodies whose machine transcripts have no speaker labels: how many recordings, how many are already in progress, and how much audio. A joint meeting's recording counts for each of its bodies.",
    effect: "read",
    input: z.object({}),
    run: (_, api) => api({ path: "/api/admin/transcription/unlabeled" }),
  }),
  defineTool({
    name: "redo_with_speaker_labels",
    title: "Redo transcripts with speaker labels",
    description:
      "Queues one meeting's or one public body's unlabeled machine transcripts for a transcription worker to make again with speaker labels. Give `meetingId` or `bodyId`, not both. With a `meetingId`, `again: true` also redoes transcripts that already have labels, such as after the labels improve; names people confirmed for its speakers are lost. Queues at most 100 recordings a call, newest first; `remaining` says how many are left. The new text replaces the old for good, and queued recordings can't be canceled, so check the count with the admin first.",
    effect: "destroy",
    input: z.object({
      meetingId: typeId("meeting").optional(),
      bodyId: typeId("body").optional(),
      again: z.boolean().optional(),
    }),
    run: (scope, api) =>
      api({
        method: "POST",
        path: "/api/admin/transcription/redo",
        body: scope,
      }),
  }),
];
