/** The rules for tools that start or stop work, or delete (ADR 0025). */
import {
  record,
  rowById,
  runState,
  sourceOf,
  transcription,
  type Input,
} from "./change-targets.ts";
import { importCost, transcriptionCost } from "./policy-words.ts";
import type { ToolPolicy } from "./policy.ts";

export const jobPolicies: Record<string, ToolPolicy> = {
  run_import: {
    access: "jobs",
    change: {
      targets: (i) => [sourceOf(i)],
      public: false,
      jobs: "One import.",
      cost: importCost,
    },
  },
  start_backfill: {
    access: "jobs",
    change: {
      targets: (i) => [sourceOf(i)],
      public: false,
      jobs: "One import for each stretch of dates, until it reaches the first.",
      cost: importCost,
    },
  },
  change_backfill: {
    access: "jobs",
    change: {
      targets: (i) => [record("Backfill", "/api/admin/backfills")(i)],
      public: false,
      jobs: "Resuming queues the next import.",
      irreversible: "A cancelled backfill can't be resumed.",
    },
  },
  run_job: {
    access: "jobs",
    change: {
      targets: () => [{ id: "site", label: "The whole site" }],
      public: false,
      jobs: "`imports` starts one import for every enabled source; `links` and `transcripts` start one run each.",
      cost: transcriptionCost,
    },
  },
  retry_run: {
    access: "jobs",
    change: {
      targets: (i) => [record("Run", "/api/admin/activity", "id", runState)(i)],
      public: false,
      jobs: "The same work again.",
    },
  },
  stop_run: {
    access: "jobs",
    change: {
      targets: (i) => [record("Run", "/api/admin/activity", "id", runState)(i)],
      public: false,
      irreversible: "A stopped run can't go on; it can only be retried.",
    },
  },
  set_schedule_paused: {
    access: "jobs",
    change: {
      targets: (i) => [
        {
          id: String(i.target),
          label: `Schedule: ${String(i.target)}`,
          read: { path: "/api/admin/schedule" },
          pick: (answer) => {
            const { allPaused, schedules } = answer as {
              allPaused: unknown;
              schedules: { key: string; pause: unknown }[];
            };
            if (i.target === "all") return { paused: allPaused !== null };
            const row = schedules.find((s) => s.key === i.target);
            return row && { paused: row.pause !== null };
          },
        },
      ],
      public: false,
      jobs: "Resuming lets scheduled work start again.",
    },
  },
  transcribe_meeting: {
    access: "jobs",
    change: {
      targets: (i) => [transcription(i.meetingId)],
      public: true,
      jobs: "One transcription.",
      cost: transcriptionCost,
    },
  },

  delete_press_item: {
    access: "destructive",
    change: {
      targets: (i) => [record("Press item", "/api/admin/press")(i)],
      public: true,
      irreversible: "The article and its links are deleted.",
    },
  },
  remove_recording_channel: {
    access: "destructive",
    change: {
      targets: (i) => [
        {
          id: String(i.id),
          label: "Recording channel",
          read: { path: "/api/admin/recordings" },
          // Leaves out when it was last checked, which changes by itself.
          pick: (answer) => {
            const row = rowById(i.id)(answer) as Input | undefined;
            return row && { name: row.bodyName, channel: row.channelId };
          },
        },
      ],
      public: false,
      irreversible: "The channel's settings are deleted.",
    },
  },
  redo_with_speaker_labels: {
    access: "destructive",
    change: {
      targets: (i) =>
        i.meetingId
          ? [transcription(i.meetingId)]
          : [
              {
                id: String(i.bodyId),
                label: "Public body",
                read: { path: "/api/admin/transcription/unlabeled" },
                pick: (answer) => {
                  const { bodies } = answer as { bodies: unknown };
                  const row = rowById(i.bodyId)(bodies) as Input | undefined;
                  return row && { name: row.name, recordings: row.recordings };
                },
              },
            ],
      public: true,
      jobs: "At most 100 transcriptions, on a transcription worker.",
      irreversible:
        "New text replaces the old, and queued recordings can't be canceled. Redoing labeled ones loses the names people confirmed.",
    },
  },
};
