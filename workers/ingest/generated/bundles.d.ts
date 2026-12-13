// Types for bundles.js, which scripts/build-plugins.ts generates.

/** The SDK as one ES module, imported in sandboxes as `@pma/source-sdk`. */
export declare const sdk: string;

/**
 * Each plugin in the repository as one ES module, keyed by its directory
 * name without `source-` (the plugin ID).
 */
export declare const plugins: Readonly<Record<string, string>>;
