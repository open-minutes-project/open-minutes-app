import type { Action, ViewerRole } from "@pma/auth";

/** Who's visiting, as `/api/viewer` reports it. */
export interface Viewer {
  role: ViewerRole;
  abilities: Action[];
  email: string | null;
  name: string | null;
  pendingReviews: number;
}

const anonymous: Viewer = {
  role: "public",
  abilities: [],
  email: null,
  name: null,
  pendingReviews: 0,
};

/**
 * The visitor's role and what they may do, fetched once per page load (on the
 * server for the first render) and shared. Use it to show or hide controls;
 * the server checks again on every write (ADR 0012).
 * @returns The viewer, a `can` helper, and `refresh` for after signing in.
 */
export function useViewer() {
  const { data, refresh } = useFetch<Viewer>("/api/viewer", {
    key: "viewer",
    default: () => anonymous,
  });
  const viewer = computed(() => data.value ?? anonymous);
  return {
    viewer,
    can: (action: Action) => viewer.value.abilities.includes(action),
    refresh,
  };
}
