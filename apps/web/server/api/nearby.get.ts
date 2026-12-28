import { findNearby } from "@pma/db";

/**
 * What's tracked near the visitor, for the home page: around the place they
 * picked, or else Cloudflare's estimate from their IP address. It differs per
 * visitor, so it's never cached, and stays out of `edgeCacheKind`.
 * @param event The current request.
 * @returns The place and its meetings, or `place: null` when unknown.
 */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "private, no-store");
  const saved = parsePlace(getCookie(event, placeCookie));
  const place = saved ?? placeFromCf(event.context.cf);
  if (!place) return { place: null };
  const nearby = await findNearby(useDb(event), place);
  const withPath = (m: (typeof nearby.upcoming)[number]) =>
    Object.assign(m, { path: meetingPath(m) });
  const { county } = nearby;
  return {
    place: {
      ...place,
      // A ZIP decides its own state, whichever was picked with it.
      state: county && !place.city ? county.state : place.state,
      // A guess at a ZIP we can't place is no use to the visitor.
      zip: saved || county ? place.zip : null,
    },
    picked: saved !== null,
    state: nearby.state,
    county,
    scope: nearby.scope,
    cityFound: nearby.cityFound,
    total: nearby.total,
    places: nearby.places.map((p) =>
      Object.assign(p, { path: jurisdictionPath(p) }),
    ),
    upcoming: nearby.upcoming.map((m) => withPath(m)),
    recent: nearby.recent.map((m) => withPath(m)),
  };
});
