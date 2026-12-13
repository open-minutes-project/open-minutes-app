import type { PluginCache } from "@pma/source-sdk";
/**
 * Caches lent to plugin sandboxes: a source's cache as an RPC target, passed
 * with each call, and a throwaway one for test runs.
 */
import { RpcTarget } from "cloudflare:workers";

/** A source's cache, passed to a sandbox with each call. */
export class CacheTarget extends RpcTarget {
  readonly #cache: PluginCache;

  /** @param cache The cache to expose. */
  constructor(cache: PluginCache) {
    super();
    this.#cache = cache;
  }

  /**
   * @param key The key.
   * @returns The value, if any.
   */
  async get(key: string): Promise<string | undefined> {
    return await this.#cache.get(key);
  }

  /**
   * @param key The key.
   * @param value The value.
   * @param options Expiry.
   */
  async put(
    key: string,
    value: string,
    options?: { ttlSeconds?: number },
  ): Promise<void> {
    await this.#cache.put(key, value, options);
  }

  /** @param key The key. */
  async delete(key: string): Promise<void> {
    await this.#cache.delete(key);
  }
}

/**
 * A cache kept for one test run only.
 * @returns The cache.
 */
export function memoryCache(): PluginCache {
  const data = new Map<string, string>();
  return {
    get: (key) => Promise.resolve(data.get(key)),
    put: (key, value) => {
      data.set(key, value);
      return Promise.resolve();
    },
    delete: (key) => {
      data.delete(key);
      return Promise.resolve();
    },
  };
}
