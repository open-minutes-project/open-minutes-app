/**
 * Finds closed-session citations in an agenda's words and normalizes them in
 * a state's style, so they match stored legal authorities.
 */
import type { CitationStyle } from "./profile.ts";

const subsections = String.raw`((?:\s*\(\s*[0-9a-zA-Z]+\s*\))*)`;
const continuation = new RegExp(
  String.raw`^\s*(?:,\s*and|,|&|and|or)\s*((?:\(\s*[0-9a-zA-Z]+\s*\)\s*)+)`,
  "u",
);

/**
 * Splits `(2)( E )` into `["2", "E"]`.
 *
 * @param text Parenthesized subsections.
 * @returns The parts, trimmed.
 */
function parts(text: string): string[] {
  return [...text.matchAll(/\(\s*([0-9a-zA-Z]+)\s*\)/gu)].map(
    (m) => m[1] ?? "",
  );
}

/**
 * Writes a citation in normalized form.
 *
 * @param style The state's style.
 * @param section The section number.
 * @param subs Its subsections.
 * @returns e.g. `ORS 192.660(2)(e)`.
 */
function format(style: CitationStyle, section: string, subs: string[]): string {
  const written = subs
    .map((s) => `(${style.lowercaseSubsections ? s.toLowerCase() : s})`)
    .join("");
  return `${style.prefix}${section}${written}`;
}

/**
 * Finds the citations in a closed session's description. A trailing list of
 * subsections ("ORS 192.660(2)(e) and (f)", "… (2)(f) and (2)(h)") replaces
 * the last subsections of the citation before it.
 *
 * @param text What the agenda says, e.g. "ORS 192.660(2)(e) & (f)".
 * @param style The state's citation style.
 * @returns Normalized citations, in order, without repeats.
 */
export function parseCitations(text: string, style: CitationStyle): string[] {
  const found: string[] = [];
  const add = (c: string): void => {
    if (!found.includes(c)) found.push(c);
  };
  const pattern = new RegExp(`${style.section}${subsections}`, "giu");
  for (const m of text.matchAll(pattern)) {
    const section = m[1] ?? "";
    let subs = parts(m[2] ?? "");
    add(format(style, section, subs));
    let rest = text.slice((m.index ?? 0) + m[0].length);
    for (
      let c = continuation.exec(rest);
      c !== null;
      c = continuation.exec(rest)
    ) {
      const extra = parts(c[1] ?? "");
      subs = [
        ...subs.slice(0, Math.max(0, subs.length - extra.length)),
        ...extra,
      ];
      add(format(style, section, subs));
      rest = rest.slice(c[0].length);
    }
  }
  return found;
}
