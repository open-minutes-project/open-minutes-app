/**
 * Press coverage: news articles an admin links by hand to the
 * meetings, agenda items, bodies and people they cover. Kept apart from
 * official records; only metadata and links are stored, never article text.
 */
import type { Db } from "./index.ts";
import { selectInChunks } from "./limits.ts";
import { parseTypeId } from "./typeid.ts";

/** The kinds of record a press item can be linked to. */
export type PressTargetKind = "meeting" | "agenda_item" | "body" | "person";

export const pressTargetKinds: readonly PressTargetKind[] = [
  "meeting",
  "agenda_item",
  "body",
  "person",
];

/** The `press_link` column for each kind of target. */
export const pressTargetColumn = {
  meeting: "meeting_id",
  agenda_item: "agenda_item_id",
  body: "body_id",
  person: "person_id",
} as const satisfies Record<PressTargetKind, string>;

/** A meeting, as shown beside press coverage. */
export interface PressMeetingRef {
  id: string;
  title: string;
  startAt: string;
  timeZone: string;
}

/** A record a press item is linked to, with what's needed to name it. */
export type PressTarget =
  | ({ kind: "meeting" } & PressMeetingRef)
  | {
      kind: "agenda_item";
      id: string;
      number: string | null;
      title: string;
      meeting: PressMeetingRef;
    }
  | { kind: "body"; id: string; name: string }
  | { kind: "person"; id: string; name: string };

/** What an admin enters for a press item. */
export interface PressInput {
  url: string;
  headline: string;
  outlet: string;
  author: string | null;
  /** `YYYY-MM-DD`. */
  publishedOn: string;
  archiveUrl: string | null;
  /** TypeIDs of the meetings, agenda items, bodies and people it covers. */
  targets: string[];
}

/** A press item's own fields. */
export interface PressItem {
  id: string;
  url: string;
  headline: string;
  outlet: string;
  author: string | null;
  publishedOn: string;
  archiveUrl: string | null;
}

/** A press item with its links, for the admin pages. */
export interface PressItemDetail extends PressItem {
  addedBy: string | null;
  createdAt: string;
  links: (PressTarget & { addedBy: string | null; addedAt: string })[];
}

/** A press item as shown on a meeting, body or person page. */
export interface PressCoverageItem extends PressItem {
  /** Whether link-health checks found the article gone. */
  broken: boolean;
  /** On a meeting page, the agenda items it's linked to, if any. */
  agendaItems: { id: string; number: string | null; title: string }[];
}

/**
 * Which kind of record a TypeID names, if a press item can link to it.
 * @param id A TypeID.
 * @returns The kind, or `undefined` for any other ID.
 */
export function pressTargetKind(id: string): PressTargetKind | undefined {
  const prefix = parseTypeId(id)?.prefix;
  return pressTargetKinds.find((k) => k === prefix);
}

/**
 * Finds the record an admin means from a pasted page link or ID. A meeting
 * link ending in `#agenda_item_…` (each agenda item's anchor) means the item.
 * @param text A TypeID, or a URL or path containing one.
 * @returns The TypeID, or `undefined` if there isn't one.
 */
export function parsePressTarget(text: string): string | undefined {
  const pattern =
    /(?:meeting|agenda_item|body|person)_[0-7][0-9a-hjkmnp-tv-z]{25}/gu;
  const found = text.trim().toLowerCase().match(pattern);
  // The last one wins: the anchor comes after the meeting.
  return found?.at(-1);
}

const meetingColumns = [
  "m.id",
  "m.title",
  "m.start_at as startAt",
  "m.time_zone as timeZone",
] as const;

/**
 * Loads meetings and agenda items by ID.
 * @param db The database.
 * @param meetingIds Meeting TypeIDs.
 * @param itemIds Agenda item TypeIDs.
 * @returns The ones that exist.
 */
async function loadMeetingTargets(
  db: Db,
  meetingIds: readonly string[],
  itemIds: readonly string[],
): Promise<PressTarget[]> {
  const [meetings, items] = await Promise.all([
    selectInChunks(
      meetingIds,
      async (ids) =>
        await db
          .selectFrom("meeting as m")
          .select(meetingColumns)
          .where("m.id", "in", ids)
          .execute(),
    ),
    selectInChunks(
      itemIds,
      async (ids) =>
        await db
          .selectFrom("agenda_item as i")
          .innerJoin("meeting as m", "m.id", "i.meeting_id")
          .select(["i.id as itemId", "i.number", "i.title as itemTitle"])
          .select(meetingColumns)
          .where("i.id", "in", ids)
          .execute(),
    ),
  ]);
  return [
    ...meetings.map((m) => Object.assign(m, { kind: "meeting" as const })),
    ...items.map(({ itemId, number, itemTitle, ...meeting }) => ({
      kind: "agenda_item" as const,
      id: itemId,
      number,
      title: itemTitle,
      meeting,
    })),
  ];
}

/**
 * Loads bodies or people by ID.
 * @param db The database.
 * @param kind Which.
 * @param ids Their TypeIDs.
 * @returns The ones that exist.
 */
async function loadNamedTargets(
  db: Db,
  kind: "body" | "person",
  ids: readonly string[],
): Promise<PressTarget[]> {
  if (ids.length === 0) return [];
  const rows = await selectInChunks(
    ids,
    async (run) =>
      await db
        .selectFrom(kind)
        .select(["id", "name"])
        .where("id", "in", run)
        .execute(),
  );
  return rows.map((r) => Object.assign(r, { kind }));
}

/**
 * Loads the records that TypeIDs name, leaving out unknown ones.
 * @param db The database.
 * @param ids TypeIDs of meetings, agenda items, bodies or people.
 * @returns Each known record, keyed by its ID.
 */
export async function describePressTargets(
  db: Db,
  ids: readonly string[],
): Promise<Map<string, PressTarget>> {
  const byKind = Map.groupBy(ids, (id) => pressTargetKind(id));
  const want = (kind: PressTargetKind) => byKind.get(kind) ?? [];
  const found = await Promise.all([
    loadMeetingTargets(db, want("meeting"), want("agenda_item")),
    loadNamedTargets(db, "body", want("body")),
    loadNamedTargets(db, "person", want("person")),
  ]);
  return new Map(found.flat().map((t) => [t.id, t]));
}
