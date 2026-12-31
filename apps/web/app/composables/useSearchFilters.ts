/** A filter on a search, sent as a query parameter while it applies. */
export interface SearchFilter {
  name: string;
  value: string;
  kind: string;
  label: string;
  /** The body's place, kept whole when a long label is cut. */
  place?: string;
}

/** Path sections that name a record the search can be scoped to. */
const placeKinds: Record<string, "jurisdiction" | "body" | "meeting"> = {
  jurisdictions: "jurisdiction",
  bodies: "body",
  meetings: "meeting",
};

/** What `/api/nav` says about the record in view. */
interface ScopeRecord {
  jurisdiction: { id: string; name: string };
  bodyId: string | null;
  bodies: { id: string; name: string }[];
  meeting: { id: string; date: string } | null;
}

/**
 * Filters for the place (body or jurisdiction) and meeting being viewed.
 * @param scope The record in view.
 * @param locale The visitor's locale, for dates.
 * @returns The filters.
 */
function placeFilters(scope: ScopeRecord, locale: string): SearchFilter[] {
  const { jurisdiction, meeting } = scope;
  const body = scope.bodies.find((b) => b.id === scope.bodyId);
  const found: SearchFilter[] = [
    body
      ? {
          name: "body",
          value: body.id,
          kind: "in",
          label: body.name,
          place: jurisdiction.name,
        }
      : {
          name: "jurisdiction",
          value: jurisdiction.id,
          kind: "in",
          label: jurisdiction.name,
        },
  ];
  if (meeting) {
    found.push({
      name: "meeting",
      value: meeting.id,
      kind: "meeting on",
      label: formatDate(meeting.date, locale),
    });
  }
  return found;
}

/**
 * The search page's own filters: record type, transcript when it was found, and
 * date range.
 * @param param Reads a query parameter.
 * @param locale The visitor's locale, for dates.
 * @returns The filters that apply.
 */
export function recordFilters(
  param: (name: string) => string,
  locale: string,
): SearchFilter[] {
  const found: SearchFilter[] = [];
  const type = param("type");
  const typeLabel = artifactTypePlurals[type] ?? artifactTypeLabels[type];
  if (typeLabel) {
    found.push({
      name: "type",
      value: type,
      kind: "only",
      label: typeLabel.toLowerCase(),
    });
  }
  const transcript = param("transcript");
  if (transcript === "yes" || transcript === "no") {
    found.push({
      name: "transcript",
      value: transcript,
      kind: "only",
      label: `meetings ${transcript === "yes" ? "with" : "without"} transcripts`,
    });
  }
  if (param("found") === "week") {
    found.push({
      name: "found",
      value: "week",
      kind: "found",
      label: "in the last 7 days",
    });
  }
  for (const name of ["from", "to"]) {
    const date = param(name);
    if (date) {
      found.push({
        name,
        value: date,
        kind: name,
        label: formatDate(date, locale),
      });
    }
  }
  return found;
}

/**
 * The filters a search from this page carries: the place in view, and on the
 * search page the ones in its URL. The search bar and the search page share
 * them, and the place is fetched once.
 * @returns The filters, and a reader for query parameters. Await it, so the
 *   server's page has the place's name.
 */
export async function useSearchFilters() {
  const locale = useLocale();
  const route = useRoute();
  const onSearchPage = computed(() => route.path === "/search");

  /**
   * Reads one query parameter as a string.
   * @param name The parameter.
   * @returns Its first value, or an empty string.
   */
  function param(name: string): string {
    const value = route.query[name];
    const first = Array.isArray(value) ? value[0] : value;
    return typeof first === "string" ? first : "";
  }

  // The record to scope the search to: the one in the URL, or on the search
  // page the narrowest one in the query.
  const place = computed(() => {
    if (onSearchPage.value) {
      for (const kind of ["meeting", "body", "jurisdiction"] as const) {
        const id = param(kind);
        if (id) return { kind, id };
      }
      return null;
    }
    const [, section = "", id] = route.path.split("/");
    const kind = placeKinds[section];
    return kind && id ? { kind, id } : null;
  });

  // Only this place and a few of its bodies: never the whole site.
  const { data: nav } = await useFetch("/api/nav", {
    query: computed(() => place.value ?? {}),
  });
  const filters = computed(() => [
    ...(place.value && nav.value ? placeFilters(nav.value, locale) : []),
    ...(onSearchPage.value ? recordFilters(param, locale) : []),
  ]);

  return { filters, onSearchPage, param };
}
