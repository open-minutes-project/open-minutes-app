/**
 * Guards every admin API. Admin pages are guarded by the `admin` route
 * middleware, but the data behind them is only served from `/api/admin/`, so
 * this is the check that protects it.
 * @param event The current request.
 * @returns Nothing; throws 401 or 403 for anyone but a signed-in admin.
 */
export default defineEventHandler(async (event) => {
  const { pathname } = getRequestURL(event);
  // Says who's signed in, for the page that sets up a second factor.
  if (pathname === "/api/admin/me") return;
  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
    event.context.admin = await requireAdmin(event);
  }
});
