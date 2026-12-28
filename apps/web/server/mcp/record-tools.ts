/**
 * Admin MCP tools for records whose lists run long: a meeting's transcripts,
 * a body's missing records, and broken links. Each gives a page at a time.
 */
import { z } from "zod";

import { defineTool, onePage, pageInput, ToolError, typeId } from "./tool.ts";

/** A transcript as the API returns it: the parts these tools read. */
interface Transcript {
  artifactId: string;
  passages: { start: number; text: string; href?: string | null }[];
}

export const recordTools = [
  defineTool({
    name: "get_meeting",
    title: "Meeting details",
    description:
      "One meeting: its editable fields, agenda, records, corrections and transcription state. Transcripts are listed with how many passages each has; read them with get_transcript.",
    effect: "read",
    input: z.object({ id: typeId("meeting") }),
    run: async ({ id }, api) => {
      const [editable, found, transcription] = await Promise.all([
        api({ path: `/api/admin/meetings/${id}` }),
        api({ path: `/api/meetings/${id}` }),
        api({ path: `/api/admin/meetings/${id}/transcription` }),
      ]);
      const { transcripts, ...record } = found as {
        transcripts?: Transcript[];
      };
      return {
        editable,
        record: {
          ...record,
          transcripts: (transcripts ?? []).map(({ passages, ...about }) =>
            Object.assign(about, { passages: passages.length }),
          ),
        },
        transcription,
      };
    },
  }),
  defineTool({
    name: "get_transcript",
    title: "Transcript",
    description:
      "What was said at a meeting, 100 passages a page. `start` is milliseconds into the recording. A turn's `speaker` number is named in `speakers` when that person is known: `confirmed` by someone, `matched` when the words and the agenda or minutes agree, or `likely` from the words alone. Gives the meeting's first transcript unless `artifactId` names another from get_meeting. To find a word, use search_records.",
    effect: "read",
    input: z.object({
      meetingId: typeId("meeting"),
      artifactId: typeId("artifact").optional(),
      page: pageInput,
    }),
    run: async ({ meetingId, artifactId, page }, api) => {
      const { transcripts } = (await api({
        path: `/api/meetings/${meetingId}/transcript`,
      })) as { transcripts: Transcript[] };
      const transcript = artifactId
        ? transcripts.find((t) => t.artifactId === artifactId)
        : transcripts[0];
      if (!transcript) throw new ToolError("No such transcript");
      const { passages, ...about } = transcript;
      // Each passage's link repeats the video's address and `start`.
      const rows = passages.map(({ href: _href, ...passage }) => passage);
      return { ...about, ...onePage(rows, page, 100) };
    },
  }),
  defineTool({
    name: "get_body_coverage",
    title: "A body's missing records",
    description:
      "Which of a public body's meetings in one year are missing agendas, minutes, recordings or transcripts, 50 meetings a page, with the rules that say which are expected and a summary of the year.",
    effect: "read",
    input: z.object({
      id: typeId("body"),
      year: z
        .int()
        .min(1900)
        .max(2200)
        .optional()
        .describe("This year if left out"),
      page: pageInput,
    }),
    run: async ({ id, year = new Date().getUTCFullYear(), page }, api) => {
      const { meetings, ...coverage } = (await api({
        path: `/api/bodies/${id}/coverage`,
        query: { year },
      })) as { meetings: unknown[] };
      return { year, ...coverage, meetings: onePage(meetings, page) };
    },
  }),
  defineTool({
    name: "list_problem_links",
    title: "Broken links",
    description:
      "Records whose published link is broken or has moved, 50 a page, broken first; press articles with the same problems; and the Internet Archive backlog.",
    effect: "read",
    input: z.object({
      status: z.enum(["broken", "moved"]).optional(),
      page: pageInput,
    }),
    run: async ({ status, page }, api) => {
      const { records, ...rest } = (await api({
        path: "/api/admin/links",
      })) as { records: { status: string }[] };
      const wanted = records.filter((r) => !status || r.status === status);
      return { records: onePage(wanted, page), ...rest };
    },
  }),
];
