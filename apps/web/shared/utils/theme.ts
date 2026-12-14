/** The color themes a visitor can pick. `system` follows the device. */
export const themes = ["system", "light", "dark"] as const;

/** One of {@link themes}. */
export type Theme = (typeof themes)[number];

/** The cookie that keeps a visitor's pick, read by the server on each page. */
export const themeCookie = "theme";

/** How long a pick lasts: a year, in seconds. */
export const themeMaxAge = 60 * 60 * 24 * 365;

/**
 * Reads a theme from a cookie or form value.
 * @param value Whatever was sent.
 * @returns The theme, or `system` for anything unknown.
 */
export function parseTheme(value: unknown): Theme {
  return themes.find((t) => t === value) ?? "system";
}
