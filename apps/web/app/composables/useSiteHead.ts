/** The site's name, as page titles end with it. */
export const siteName = "Open Minutes Project";

/**
 * The head tags every page shares, the error page included: the visitor's
 * theme on `<html>`, the title's pattern, and the icons.
 */
export function useSiteHead(): void {
  const theme = useTheme();
  useHead({
    htmlAttrs: {
      "data-theme": () => (theme.value === "system" ? undefined : theme.value),
    },
    titleTemplate: (title) =>
      title && title !== siteName ? `${title} | ${siteName}` : siteName,
    link: [
      // Drawn by `pnpm icons` (scripts/icons.ts).
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/site.webmanifest" },
    ],
    meta: [
      // The header's highlighter yellow, which stays yellow in dark mode.
      { name: "theme-color", content: "#ffd52e" },
    ],
  });
}
