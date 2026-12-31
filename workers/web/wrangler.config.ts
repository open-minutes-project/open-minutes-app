import { defineWranglerConfig } from "wrangler/experimental-config";

/** How `cf build` bundles this Worker; `cloudflare.config.ts` says what it is. */
export default defineWranglerConfig({
  assetsDirectory: "../../apps/web/.output/public",
});
