/** The rules for tools that change records and sources (ADR 0025). */
import {
  body,
  created,
  meetingFields,
  place,
  record,
  reviewItems,
  sameFields,
  source,
  sourceFields,
} from "./change-targets.ts";
import { importCost, transcriptionCost } from "./policy-words.ts";
import type { ToolPolicy } from "./policy.ts";

export const changePolicies: Record<string, ToolPolicy> = {
  update_place: {
    access: "publish",
    change: {
      targets: (i) => [place(i)],
      current: sameFields,
      public: true,
    },
  },
  update_body: {
    access: "publish",
    change: {
      targets: (i) => [body(i)],
      current: sameFields,
      public: true,
    },
  },
  update_meeting: {
    access: "publish",
    change: {
      targets: (i) => [record("Meeting", "/api/admin/meetings")(i)],
      current: meetingFields,
      public: true,
      irreversible: "The correction stays in the meeting's public history.",
    },
  },
  set_transcript_start: {
    access: "publish",
    change: {
      targets: (i) => [
        record("Agenda item", "/api/admin/agenda-items", "agendaItemId")(i),
      ],
      public: true,
    },
  },
  save_press_item: {
    access: "publish",
    change: {
      targets: (i) =>
        i.id
          ? [record("Press item", "/api/admin/press")(i)]
          : [created("New press item")],
      current: sameFields,
      public: true,
    },
  },
  add_body: {
    access: "publish",
    change: {
      targets: (i) => [
        created("New public body"),
        record("Place", "/api/admin/jurisdictions", "jurisdictionId")(i),
      ],
      public: true,
    },
  },
  decide_review_item: {
    access: "publish",
    change: {
      targets: (i) =>
        reviewItems([
          ...new Set([i.id, ...((i.requestIds as string[]) ?? [])]),
        ]),
      public: true,
      irreversible:
        "The decision is final, and the person who asked is shown the note.",
    },
  },

  add_place: {
    access: "sources",
    change: {
      targets: (i) => [
        created("New place"),
        ...reviewItems((i.requestIds as string[]) ?? []),
      ],
      public: true,
      jobs: "With a source, imports start at once and repeat on the schedule.",
      irreversible: "Tracking requests it answers are closed.",
      cost: importCost,
    },
  },
  add_source: {
    access: "sources",
    change: {
      targets: () => [created("New source")],
      public: false,
      jobs: "If it's enabled, imports run on the schedule.",
      cost: importCost,
    },
  },
  update_source: {
    access: "sources",
    change: {
      targets: (i) => [source(i)],
      current: sourceFields,
      public: false,
      jobs: "If it's enabled, imports run on the schedule.",
      cost: importCost,
    },
  },
  map_source_bodies: {
    access: "sources",
    change: {
      targets: (i) => [source(i)],
      public: true,
      jobs: "Later imports file meetings under the bodies chosen here.",
    },
  },
  add_recording_channel: {
    access: "sources",
    change: {
      targets: (i) => [
        created("New recording channel"),
        record("Public body", "/api/admin/bodies", "bodyId")(i),
      ],
      public: true,
      jobs: "The channel is checked after each import round, and new recordings can be transcribed.",
      cost: transcriptionCost,
    },
  },
};
