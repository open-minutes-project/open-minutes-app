/**
 * Which locale to write dates in, picked from an Accept-Language header. In
 * `shared/` because both sides use it: pages through `useLocale()`, and the
 * server's edge cache, which keys cached pages by the same pick.
 */

/** The locale used when the visitor's languages can't be matched. */
const fallbackLocale = "en-US";

/**
 * Whether a language tag names a locale `Intl` can format dates in.
 * @param tag Such as `"en-GB"`.
 * @returns The canonical supported locale, or `undefined`.
 */
function supported(tag: string): string | undefined {
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([tag])[0];
  } catch {
    return undefined;
  }
}

/**
 * Picks the locale to write dates in from an Accept-Language header (or a
 * single tag, such as `navigator.language`).
 * @param header Such as `"en-GB,en;q=0.9,fr;q=0.8"`.
 * @returns The most preferred supported locale, else {@link fallbackLocale}.
 */
export function pickLocale(header: string | null | undefined): string {
  const ranked = (header ?? "")
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.find((x) => x.trim().startsWith("q="));
      return { tag: tag.trim(), q: q ? Number(q.trim().slice(2)) : 1, index };
    })
    .filter((x) => x.tag && x.tag !== "*" && x.q > 0)
    .toSorted((a, b) => b.q - a.q || a.index - b.index);
  for (const { tag } of ranked) {
    const locale = supported(tag);
    if (locale) return locale;
  }
  return fallbackLocale;
}
