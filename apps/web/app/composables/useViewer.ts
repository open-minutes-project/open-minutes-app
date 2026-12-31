import type { Action, ViewerRole } from "@pma/auth";

/** Who's visiting, as `/api/viewer` reports it. */
export interface Viewer {
  role: ViewerRole;
  abilities: Action[];
  email: string | null;
  name: string | null;
  /** Whether readers may send suggestions now (ADR 0028). */
  readerSuggestions: boolean;
  pendingReviews: number;
}

const anonymous: Viewer = {
  role: "public",
  abilities: [],
  email: null,
  name: null,
  readerSuggestions: false,
  pendingReviews: 0,
};

/**
 * The visitor's role and what they may do, fetched once per page load (on the
 * server for the first render) and shared. Use it to show or hide controls;
 * the server checks again on every write (ADR 0012).
 * @returns The viewer, a `can` helper, `offers` for suggestions that also show
 *   to signed-out visitors (who are asked to sign in first), `refresh` for
 *   after signing in, and `loaded`, to wait for before asking who it is
 *   outside a template.
 */
export function useViewer() {
  const request = useFetch<Viewer>("/api/viewer", {
    key: "viewer",
    default: () => anonymous,
  });
  const { data, refresh } = request;
  const viewer = computed(() => data.value ?? anonymous);
  const can = (action: Action) => viewer.value.abilities.includes(action);
  return {
    viewer,
    can,
    offers: (action: "suggest:speakers" | "suggest:link") =>
      can(action) ||
      (viewer.value.role === "public" && viewer.value.readerSuggestions),
    refresh,
    loaded: Promise.resolve(request),
  };
}
