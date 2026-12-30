import { apiDocs } from "../../../shared/utils/api-docs.ts";

/**
 * Public reference served with the same release as the API.
 * @param event The incoming request.
 * @returns Markdown documentation.
 */
export default defineEventHandler((event) => {
  setResponseHeader(event, "content-type", "text/markdown; charset=utf-8");
  return apiDocs(siteOrigin(event));
});
