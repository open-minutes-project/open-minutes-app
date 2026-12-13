/**
 * Skipping listed meetings before reading them, by the source's body
 * mappings and title rules.
 */
import { matchTitleRule } from "@pma/db";
import type { ExternalIdentifier } from "@pma/source-sdk";

import { idKey, type PlanContext } from "./plan.ts";

/**
 * Why a listed meeting needn't be read: a title rule skips it, or the listing
 * names its bodies and the source maps none of them.
 * @param ctx The source's mappings and title rules.
 * @param listing What the listing says about the meeting.
 * @param listing.title Its title, if listed.
 * @param listing.bodies Its bodies, if listed.
 * @returns The reason, or undefined to read it.
 */
export function listingSkipReason(
  ctx: Pick<PlanContext, "bodyMap" | "titleRules">,
  listing: {
    title?: string | undefined;
    bodies?: readonly ExternalIdentifier[] | undefined;
  },
): string | undefined {
  const rule = matchTitleRule(ctx.titleRules, listing.title);
  if (rule) {
    return rule.bodyId === null
      ? `a title rule skips titles with "${rule.titleIncludes}"`
      : undefined;
  }
  if (listing.bodies?.every((id) => !ctx.bodyMap.has(idKey(id)))) {
    const names = listing.bodies.map((id) => `${id.scheme} "${id.value}"`);
    return `no body is mapped for ${names.join(", ")} in this source`;
  }
  return undefined;
}
