/**
 * How an admin MCP tool is written (ADR 0019): a schema for its input, and a
 * `run` that calls this site's own API. Tools hold no rules of their own, so
 * a change made here is checked, locked and audited like one from a page.
 */
import { z } from "zod";

/** One request to this site's API, made as the admin. */
export interface ApiRequest {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** Such as `/api/admin/sources`. */
  path: string;
  /** Query parameters; unset ones are left out. */
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
}

/** Calls the API and returns its JSON; throws `ToolError` when refused. */
export type CallApi = (request: ApiRequest) => Promise<unknown>;

/** A refusal to show the client, in the API's own words. */
export class ToolError extends Error {}

/**
 * What a tool does, which clients use to decide when to ask first:
 * `read` changes nothing, `write` changes something that can be changed
 * back, and `destroy` removes, stops or decides something for good.
 */
export type ToolEffect = "read" | "write" | "destroy";

/** One tool, with its input type erased so tools fit in a list. */
export interface AdminTool {
  name: string;
  title: string;
  description: string;
  effect: ToolEffect;
  input: z.ZodObject;
  run: (input: unknown, api: CallApi) => Promise<unknown>;
}

/**
 * Defines a tool, checking `run` against the input's schema.
 * @param tool The tool.
 * @returns The same tool, for a list.
 */
export function defineTool<Input extends z.ZodObject>(
  tool: Omit<AdminTool, "input" | "run"> & {
    input: Input;
    run: (input: z.output<Input>, api: CallApi) => Promise<unknown>;
  },
): AdminTool {
  return {
    ...tool,
    run: (input, api) => tool.run(tool.input.parse(input), api),
  };
}

/**
 * A TypeID input. The pattern also keeps anything but an ID out of the
 * paths tools build.
 * @param prefix The record type, such as `body`.
 * @returns The schema.
 */
export function typeId(prefix: string) {
  return z
    .string()
    .regex(new RegExp(`^${prefix}_[0-9a-z]{26}$`, "u"))
    .describe(`An ID starting ${prefix}_`);
}

/** A page of a list, from 1. */
export const pageInput = z.int().min(1).optional();

/**
 * One page of a list the API returns whole, so a long one fits in a result.
 * @param items The list.
 * @param page The page, from 1.
 * @param pageSize How many to a page.
 * @returns The page, with the total.
 */
export function onePage<T>(items: readonly T[], page = 1, pageSize = 50) {
  const start = (page - 1) * pageSize;
  return {
    total: items.length,
    page,
    pages: Math.max(1, Math.ceil(items.length / pageSize)),
    rows: items.slice(start, start + pageSize),
  };
}

/** A calendar date. */
export const dateInput = z.iso.date().describe("YYYY-MM-DD");
