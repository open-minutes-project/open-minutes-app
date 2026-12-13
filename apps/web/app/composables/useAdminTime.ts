/**
 * Formats moments for admin pages in the operator's time zone
 * (`runtimeConfig.public.adminTimeZone`) and the visitor's locale.
 * @returns A formatter, such as "December 12, 2026 at 1:27 PM PST" (en-US).
 */
export function useAdminTime(): (instant: string) => string {
  const { adminTimeZone } = useRuntimeConfig().public;
  const locale = useLocale();
  return (instant) => formatTimestamp(instant, adminTimeZone, locale);
}
