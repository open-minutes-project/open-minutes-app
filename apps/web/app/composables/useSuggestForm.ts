/**
 * What a suggest form needs from its address: the values typed before an
 * error sent the visitor back, and the message for each field to fix.
 * @param messages The message for each field.
 * @returns `value(field)` and `error(field)`.
 */
export function useSuggestForm(messages: Record<string, string>): {
  value: (field: string) => string;
  error: (field: string) => string | undefined;
} {
  const route = useRoute();
  const errors = new Set(String(route.query.error ?? "").split(","));
  return {
    value: (field) => {
      const v = route.query[field];
      return typeof v === "string" ? v : "";
    },
    error: (field) =>
      errors.has(field) ? (messages[field] ?? "Check this field") : undefined,
  };
}
