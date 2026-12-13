/**
 * The locale to write dates and times in. The server picks it from the
 * request's Accept-Language header; the browser reuses the server's pick from
 * the payload, so both render the same text and hydration matches.
 * @returns A BCP 47 locale, such as `"en-US"`.
 */
export function useLocale(): string {
  const locale = useState("locale", () =>
    pickLocale(
      import.meta.server
        ? useRequestHeaders(["accept-language"])["accept-language"]
        : navigator.language,
    ),
  );
  return locale.value;
}
