/**
 * Adds schema.org structured data (JSON-LD) to the page, so search engines can
 * read a meeting as an Event and a body as a GovernmentOrganization.
 * @param data The page's item, without `@context`; `null` adds nothing.
 * @returns Nothing.
 */
export function useStructuredData(
  data: () => Record<string, unknown> | null,
): void {
  useHead({
    script: () => {
      const item = data();
      if (!item) return [];
      return [
        {
          key: "structured-data",
          type: "application/ld+json",
          // `<` escaped so no value can close the script element.
          innerHTML: JSON.stringify({
            "@context": "https://schema.org",
            ...item,
          }).replaceAll("<", String.raw`<`),
        },
      ];
    },
  });
}
