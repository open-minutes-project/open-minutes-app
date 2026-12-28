import type { RouteLocationNormalized } from "vue-router";

interface SignInState {
  role: string;
  need: "enroll" | "verify" | null;
}

/**
 * Where a page's visitor must go first: admin pages (and the review queue)
 * take an admin who has shown their second factor, pages for signed-in
 * people take anyone signed in.
 * @param to The page.
 * @param needsAdmin Whether it's an admin page.
 * @param state Who's signed in.
 * @returns The form's path, or null to continue.
 */
function formBefore(
  to: RouteLocationNormalized,
  needsAdmin: boolean,
  state: SignInState | null,
): string | null {
  if (needsAdmin && state?.role !== "admin") return SIGN_IN_PATH;
  if (!needsAdmin && (!state || state.role === "public")) return "/sign-in";
  if (state?.need === "enroll" && to.path !== SECURITY_PATH) {
    return SECURITY_PATH;
  }
  if (state?.need === "verify" && to.path !== VERIFY_PATH) return VERIFY_PATH;
  return null;
}

/**
 * Sends visitors who may not see a page to the right form. Runs on the
 * server for the first page load and in the browser after. This only hides
 * pages; the server routes check again before returning or changing anything.
 * @param to The route being navigated to.
 * @returns A redirect, or `true` to continue.
 */
async function requireSignIn(to: RouteLocationNormalized) {
  const needsAdmin =
    (isAdminPath(to.path) && to.path !== SIGN_IN_PATH) || to.path === "/review";
  if (!needsAdmin && !isSignedInPath(to.path)) return true;
  // Composables must be read before the first `await`, or the server
  // render loses the Nuxt context (NUXT_E1001).
  const nuxtApp = useNuxtApp();
  // Forwards the browser's cookies when rendering on the server.
  const fetchWithCookies = useRequestFetch();
  const state = await fetchWithCookies<SignInState>("/api/sign-in-state").catch(
    () => null,
  );
  const path = formBefore(to, needsAdmin, state);
  if (!path) return true;
  return nuxtApp.runWithContext(() =>
    navigateTo({ path, query: { next: to.fullPath } }),
  );
}

export default defineNuxtRouteMiddleware(requireSignIn);
