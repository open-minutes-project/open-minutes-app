/**
 * A source's title rules (`source.title_rules`): route meetings whose title
 * contains some text to a body, or skip them, whatever body the plugin gave.
 * For platforms that file one body's meetings under another, such as a school
 * board's budget committee.
 */

/** One rule. */
export interface TitleRule {
  /** Text the meeting's title contains, any case. */
  titleIncludes: string;
  /** The body to route to, or null to skip the meeting. */
  bodyId: string | null;
}

/**
 * Reads stored or submitted rules, listing what's wrong instead of throwing.
 * @param value Parsed JSON.
 * @returns The rules, or the problems.
 */
export function checkTitleRules(
  value: unknown,
): { ok: true; rules: TitleRule[] } | { ok: false; issues: string[] } {
  if (!Array.isArray(value)) {
    return { ok: false, issues: ["Title rules: not a list"] };
  }
  const issues: string[] = [];
  const rules: TitleRule[] = [];
  for (const [index, item] of value.entries()) {
    const rule = item as Partial<Record<keyof TitleRule, unknown>> | null;
    const text =
      typeof rule?.titleIncludes === "string" ? rule.titleIncludes.trim() : "";
    const bodyId = rule?.bodyId ?? null;
    if (text === "") {
      issues.push(`Title rule ${index + 1}: enter the text titles contain`);
    } else if (bodyId !== null && typeof bodyId !== "string") {
      issues.push(`Title rule ${index + 1}: body must be a body ID or none`);
    } else {
      rules.push({ titleIncludes: text, bodyId });
    }
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, rules };
}

/**
 * Parses a source's stored rules.
 * @param json The column's value.
 * @returns The rules; none if the value is unreadable.
 */
export function parseTitleRules(json: string): TitleRule[] {
  const checked = checkTitleRules(JSON.parse(json) as unknown);
  return checked.ok ? checked.rules : [];
}

/**
 * The first rule matching a title.
 * @param rules The source's rules, in order.
 * @param title The meeting's title.
 * @returns The rule, or undefined when none matches.
 */
export function matchTitleRule(
  rules: readonly TitleRule[],
  title: string | undefined,
): TitleRule | undefined {
  if (title === undefined) return undefined;
  const lower = title.toLowerCase();
  return rules.find((r) => lower.includes(r.titleIncludes.toLowerCase()));
}
