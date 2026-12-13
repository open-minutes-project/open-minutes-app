/** Hosts served over plain HTTP on purpose: local dev and e2e. */
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Keeps the site on HTTPS and on one address: plain-HTTP requests and `www.`
 * requests get one permanent redirect to `https://` on the bare domain, and
 * HTTPS responses carry HSTS so browsers never try HTTP again. Named `0.` so
 * it runs before the other middleware. Static assets get the same HSTS header
 * from `public/_headers`.
 * @param event The current request.
 * @returns Nothing, or a redirect.
 */
export default defineEventHandler((event) => {
  const url = getRequestURL(event);
  if (localHosts.has(url.hostname)) {
    return;
  }
  const insecure = url.protocol === "http:";
  const www = url.hostname.startsWith("www.");
  if (insecure || www) {
    url.protocol = "https:";
    if (www) {
      url.hostname = url.hostname.slice("www.".length);
    }
    return sendRedirect(event, url.href, 301);
  }
  setResponseHeader(
    event,
    "strict-transport-security",
    "max-age=31536000; includeSubDomains",
  );
});
