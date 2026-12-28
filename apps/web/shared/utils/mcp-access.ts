/** What a connected app may be allowed to do, in the admin's words (ADR 0025). */
import type { McpAccess } from "@pma/auth/mcp";

/** One choice on the approval page. */
export interface McpAccessChoice {
  scope: McpAccess;
  /** Follows "see" or "ask to". */
  label: string;
  /** Whether it's about changes, which each wait for an approval. */
  changes: boolean;
}

export const mcpAccessChoices: readonly McpAccessChoice[] = [
  { scope: "research", label: "Read public records", changes: false },
  {
    scope: "operations",
    label: "The state of sources, imports and transcription",
    changes: false,
  },
  {
    scope: "diagnostics",
    label: "Source settings, logs and error messages",
    changes: false,
  },
  {
    scope: "review",
    label: "Requests, suggestions and reports, without names or addresses",
    changes: false,
  },
  {
    scope: "vendors",
    label: "What's on a government's meeting website, by contacting it",
    changes: false,
  },
  {
    scope: "publish",
    label: "Edit places, bodies, meetings and press, and decide review items",
    changes: true,
  },
  {
    scope: "sources",
    label: "Set up places, sources and recording channels",
    changes: true,
  },
  {
    scope: "jobs",
    label: "Start, stop and schedule imports and transcriptions",
    changes: true,
  },
  {
    scope: "destructive",
    label: "Delete or replace things for good",
    changes: true,
  },
];

/**
 * Sums up a connection's access.
 * @param scopes What the admin allowed.
 * @returns A phrase per kind, such as "Read public records".
 */
export function describeMcpAccess(scopes: readonly string[]): string {
  return mcpAccessChoices
    .filter((c) => scopes.includes(c.scope))
    .map((c) => (c.changes ? `Ask to: ${c.label.toLowerCase()}` : c.label))
    .join("; ");
}
