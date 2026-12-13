import {
  buildSavePressItem,
  describePressTargets,
  localDate,
  parsePressTarget,
  type PressInput,
  type PressTarget,
} from "@pma/db";
import type { H3Event } from "h3";
import { z } from "zod";

const webUrl = z
  .url({ protocol: /^https?$/u, message: "Enter a web address (https://…)" })
  .trim();

// Links are entered as pasted page links or IDs, resolved on the server.
const pressForm = z.strictObject({
  url: webUrl,
  headline: z.string().trim().min(1, "Enter the headline"),
  outlet: z.string().trim().min(1, "Enter the outlet"),
  author: z.string().trim(),
  publishedOn: z.iso.date("Enter the date as YYYY-MM-DD"),
  archiveUrl: z.union([z.literal(""), webUrl]),
  links: z.array(z.string()),
});

/**
 * Stops the request with a 422 listing what to fix.
 * @param issues One line per problem.
 * @returns Never.
 */
function reject(issues: string[]): never {
  throw createError({
    statusCode: 422,
    statusMessage: "The press item has problems",
    data: { issues },
  });
}

/**
 * Resolves each pasted link to a meeting, agenda item, body or person here.
 * @param event The current request.
 * @param links What the admin entered, one per link.
 * @returns The records' TypeIDs, without duplicates.
 */
async function resolveLinks(
  event: H3Event,
  links: string[],
): Promise<string[]> {
  const issues: string[] = [];
  const ids: string[] = [];
  for (const [index, text] of links.entries()) {
    if (text.trim() === "") continue;
    const id = parsePressTarget(text);
    if (id) ids.push(id);
    else {
      issues.push(
        `Link ${index + 1}: not a meeting, agenda item, body or person page`,
      );
    }
  }
  const found = await describePressTargets(useDb(event), ids);
  for (const id of ids) {
    if (!found.has(id)) issues.push(`Links: nothing here has the ID "${id}"`);
  }
  if (ids.length === 0 && issues.length === 0) {
    issues.push("Links: add at least one page the article covers");
  }
  if (issues.length > 0) reject(issues);
  return [...new Set(ids)];
}

/**
 * Reads and validates a press item from the admin form.
 * @param event The current request.
 * @returns The item, with every link resolved to a record that exists.
 */
export async function readPressInput(event: H3Event): Promise<PressInput> {
  const parsed = pressForm.safeParse(await readBody(event));
  if (!parsed.success) {
    reject(
      parsed.error.issues.map((i) =>
        [i.path.map(String).join("."), i.message].filter(Boolean).join(": "),
      ),
    );
  }
  const { links, author, archiveUrl, ...fields } = parsed.data;
  return {
    ...fields,
    author: author || null,
    archiveUrl: archiveUrl || null,
    targets: await resolveLinks(event, links),
  };
}

/**
 * Adds a press item, or replaces an existing one's fields and links, all at
 * once. Two items can't share a URL.
 * @param event The current request.
 * @param input The validated item.
 * @param id The item to edit; omit to add one.
 * @returns The item's ID.
 */
export async function savePressItem(
  event: H3Event,
  input: PressInput,
  id?: string,
): Promise<string> {
  const db = useDb(event);
  const duplicate = await db
    .selectFrom("press_item")
    .select("id")
    .where("url", "=", input.url)
    .$if(id !== undefined, (q) => q.where("id", "<>", id!))
    .executeTakeFirst();
  if (duplicate) reject(["URL: this article has already been added"]);
  const plan = await buildSavePressItem(db, input, {
    id,
    userId: event.context.admin!.id,
    now: new Date().toISOString(),
  });
  await runBatch(event, plan.statements);
  return plan.id;
}

/**
 * Names a linked record and gives its page.
 * @param target The record.
 * @returns Its label, its page path and its kind, for people.
 */
export function describeTarget(target: PressTarget): {
  label: string;
  path: string;
  kindLabel: string;
} {
  switch (target.kind) {
    case "meeting": {
      return {
        label: `${target.title}, ${localDate(target.startAt, target.timeZone)}`,
        path: meetingPath(target),
        kindLabel: "Meeting",
      };
    }
    case "agenda_item": {
      const { meeting } = target;
      return {
        label: `${target.number ? `${target.number}. ` : ""}${target.title} (${meeting.title}, ${localDate(meeting.startAt, meeting.timeZone)})`,
        path: `${meetingPath(meeting)}#${target.id}`,
        kindLabel: "Agenda item",
      };
    }
    case "body": {
      return { label: target.name, path: bodyPath(target), kindLabel: "Body" };
    }
    case "person": {
      return {
        label: target.name,
        path: personPath(target),
        kindLabel: "Person",
      };
    }
  }
}
