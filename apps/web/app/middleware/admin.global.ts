import type { RouteLocationNormalized } from "vue-router";

interface SessionResponse {
  user?: { role?: string; suspendedAt?: string | null };
}

/**
 * Sends visitors who may not see a page to the right sign-in form: admin
 * pages (and the review queue) to the admin sign-in, pages for signed-in
 * people to the email-link sign-in. Runs on the server for the first page
 * load and in the browser after. This only hides pages; the server routes
 * check again before returning or changing anything.
 * @param to The route being navigated to.
 * @returns A redirect to sign-in, or `true` to continue.
 */
async function requireSignIn(to: RouteLocationNormalized) {
  const needsAdmin =
    (isAdminPath(to.path) && to.path !== SIGN_IN_PATH) || to.path === "/review";
  const needsUser = !needsAdmin && isSignedInPath(to.path);
  if (!needsAdmin && !needsUser) return true;
  // Composables must be read before the first `await`, or the server
  // render loses the Nuxt context (NUXT_E1001).
  const nuxtApp = useNuxtApp();
  // Forwards the browser's cookies when rendering on the server.
  const fetchWithCookies = useRequestFetch();
  const session = await fetchWithCookies<SessionResponse | null>(
    "/api/auth/get-session",
  ).catch(() => null);
  const user = session?.user;
  const allowed = needsAdmin
    ? user?.role === "admin" && !user.suspendedAt
    : Boolean(user && !user.suspendedAt);
  if (allowed) return true;
  return nuxtApp.runWithContext(() =>
    navigateTo({
      path: needsAdmin ? SIGN_IN_PATH : "/sign-in",
      query: { next: to.fullPath },
    }),
  );
}

export default defineNuxtRouteMiddleware(requireSignIn);
