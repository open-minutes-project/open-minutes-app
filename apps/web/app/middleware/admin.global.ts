import type { RouteLocationNormalized } from "vue-router";

interface SessionResponse {
  user?: { role?: string };
}

/**
 * Sends anyone who isn't a signed-in admin from admin pages to the sign-in
 * form. Runs on the server for the first page load and in the browser after.
 * This only hides pages; `server/middleware/admin.ts` protects the data.
 * @param to The route being navigated to.
 * @returns A redirect to sign-in, or `true` to continue.
 */
async function requireAdminPage(to: RouteLocationNormalized) {
  if (isAdminPath(to.path) && to.path !== SIGN_IN_PATH) {
    // Composables must be read before the first `await`, or the server
    // render loses the Nuxt context (NUXT_E1001).
    const nuxtApp = useNuxtApp();
    // Forwards the browser's cookies when rendering on the server.
    const fetchWithCookies = useRequestFetch();
    const session = await fetchWithCookies<SessionResponse | null>(
      "/api/auth/get-session",
    ).catch(() => null);
    if (session?.user?.role !== "admin") {
      return nuxtApp.runWithContext(() =>
        navigateTo({ path: SIGN_IN_PATH, query: { next: to.fullPath } }),
      );
    }
  }
  return true;
}

export default defineNuxtRouteMiddleware(requireAdminPage);
