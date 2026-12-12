/**
 * Sends `www.` requests to the bare domain, so the site has one address.
 * @param event The current request.
 * @returns Nothing, or a permanent redirect for a `www.` host.
 */
export default defineEventHandler((event) => {
  const url = getRequestURL(event);
  if (url.hostname.startsWith("www.")) {
    url.hostname = url.hostname.slice("www.".length);
    return sendRedirect(event, url.href, 301);
  }
});
