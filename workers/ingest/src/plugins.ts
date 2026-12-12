/**
 * Plugins bundled into the ingest Worker, keyed by plugin ID. A source names
 * one of these in `plugin_id`; add new plugins here.
 */
import boardbook from "@pma/source-boardbook";
import clackamasCounty from "@pma/source-clackamas-county";
import diligentCommunity from "@pma/source-diligent-community";
import example from "@pma/source-example";
import type { SourcePlugin } from "@pma/source-sdk";

/** Every plugin the Worker can run. */
export const plugins: ReadonlyMap<string, SourcePlugin<unknown>> = new Map(
  [example, boardbook, clackamasCounty, diligentCommunity].map((p) => [
    p.id,
    p as SourcePlugin<unknown>,
  ]),
);
