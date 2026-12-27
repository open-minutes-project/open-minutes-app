/**
 * What's tracked near the visitor, fetched by the browser only: pages are
 * cached for everyone, so the server never renders a place. Components
 * sharing it make one request.
 * @returns The answer, whether it failed, and `refresh` for after a new pick.
 */
export function useNearby() {
  return useFetch("/api/nearby", { key: "nearby", server: false, lazy: true });
}
