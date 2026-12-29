/**
 * Keep the entire versioned research API read-only, including unknown routes.
 * @param event Incoming request.
 * @returns Nothing when the request may proceed.
 */
export default defineEventHandler((event) => {
  if (!/^\/v1(?:\/|$)/u.test(getRequestURL(event).pathname)) return;
  if (event.method !== "GET" && event.method !== "HEAD") {
    setResponseHeader(event, "allow", "GET, HEAD");
    throw createError({ statusCode: 405, statusMessage: "Read-only API" });
  }
});
