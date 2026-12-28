/**
 * Plugins the app can run, keyed by plugin ID. A source names one of these in
 * `plugin_id`; register new plugins here. The ingest Worker runs them and the
 * admin pages validate settings against them.
 */
import boardbook from "@pma/source-boardbook";
import civicclerk from "@pma/source-civicclerk";
import clackamasCounty from "@pma/source-clackamas-county";
import diligentCommunity from "@pma/source-diligent-community";
import example from "@pma/source-example";
import granicus from "@pma/source-granicus";
import legistar from "@pma/source-legistar";
import portlandGov from "@pma/source-portland-gov";
import primegov from "@pma/source-primegov";
import type { SourcePlugin } from "@pma/source-sdk";

/** Every registered plugin. */
export const plugins: ReadonlyMap<string, SourcePlugin<unknown>> = new Map(
  [
    example,
    boardbook,
    civicclerk,
    clackamasCounty,
    diligentCommunity,
    granicus,
    legistar,
    portlandGov,
    primegov,
  ].map((p) => [p.id, p as SourcePlugin<unknown>]),
);
