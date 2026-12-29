/**
 * What each tool needs and does (ADR 0025), in one table the server enforces.
 * A tool missing here is never offered or run, and a unit test fails.
 */
import type { McpAccess } from "@pma/auth/mcp";

import { changePolicies } from "./change-policy.ts";
import { jobPolicies } from "./job-policy.ts";
import type { ApiRequest, ToolEffect } from "./tool.ts";

/** One record a change affects, and how to read its current state. */
export interface TargetRead {
  id: string;
  /** What to call it when its record has no name. */
  label: string;
  /** Reads it; left out for something that doesn't exist yet. */
  read?: Pick<ApiRequest, "path" | "query">;
  /** The parts that matter; everything by default. Undefined if missing. */
  pick?: (answer: unknown) => unknown;
}

/** What an admin is told before approving a change. */
export interface ChangePolicy {
  targets: (input: Record<string, unknown>) => TargetRead[];
  /** Reads the values being replaced, by input field, to show beside them. */
  current?: (answer: unknown) => Record<string, unknown>;
  /** Whether visitors see the words it sets. */
  public: boolean;
  /** Background work it starts. */
  jobs?: string;
  /** What can't be undone. */
  irreversible?: string;
  /** The limit on what it can cost. */
  cost?: string;
  /** Anything else to know. */
  note?: string;
}

/** One tool's rules. */
export interface ToolPolicy {
  /** The access a connection needs. */
  access: McpAccess;
  /** Set on every tool that changes something; it then needs an approval. */
  change?: ChangePolicy;
  /** POST routes a look-up may call, since they save nothing. */
  posts?: readonly string[];
  /** Whether results hold words written by the public or other websites. */
  untrusted?: boolean;
}

const research: ToolPolicy = { access: "research", untrusted: true };
const operations: ToolPolicy = { access: "operations", untrusted: true };
const diagnostics: ToolPolicy = { access: "diagnostics", untrusted: true };

/** Every look-up's rules. */
const lookUpPolicies: Record<string, ToolPolicy> = {
  search_records: research,
  find_places: research,
  get_place: research,
  find_bodies: research,
  get_body: research,
  list_body_meetings: research,
  get_meeting: research,
  get_transcript: research,
  get_body_coverage: research,

  get_overview: operations,
  get_editable_fields: operations,
  list_sources: operations,
  list_plugins: operations,
  list_activity: operations,
  get_schedule: operations,
  get_transcription_queue: operations,
  list_press_items: operations,
  list_recording_channels: operations,
  list_unlabeled_transcripts: operations,

  get_source: diagnostics,
  get_run: diagnostics,
  list_problem_links: diagnostics,

  list_review_queue: { access: "review", untrusted: true },

  detect_platform: {
    access: "vendors",
    posts: ["/api/admin/jurisdictions/detect"],
  },
  list_platform_bodies: {
    access: "vendors",
    posts: ["/api/admin/jurisdictions/bodies"],
    untrusted: true,
  },
};

const policies: ReadonlyMap<string, ToolPolicy> = new Map([
  ...Object.entries(lookUpPolicies),
  ...Object.entries(changePolicies),
  ...Object.entries(jobPolicies),
]);

/** Every tool that has a policy. */
export const policyNames: readonly string[] = [...policies.keys()];

/**
 * A tool's rules.
 * @param name The tool.
 * @param effect What the tool says it does.
 * @returns The rules; undefined, meaning denied, without a policy, or when a
 *   tool that changes something has no change policy or the reverse.
 */
export function policyOf(
  name: string,
  effect: ToolEffect,
): ToolPolicy | undefined {
  const policy = policies.get(name);
  if (!policy) return undefined;
  return (effect === "read") === (policy.change === undefined)
    ? policy
    : undefined;
}
