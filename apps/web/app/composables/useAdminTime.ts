/**
 * Formats moments for admin pages in the operator's time zone
 * (`runtimeConfig.public.adminTimeZone`).
 * @returns A formatter, such as "12 December 2026, 1:27 pm PST".
 */
export function useAdminTime(): (instant: string) => string {
  const { adminTimeZone } = useRuntimeConfig().public;
  return (instant) => formatTimestamp(instant, adminTimeZone);
}
