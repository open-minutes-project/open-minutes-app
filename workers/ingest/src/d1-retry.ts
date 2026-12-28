/** Repeats a D1 write that failed for a reason likely to pass. */

/**
 * Errors Cloudflare describes as passing, plus an overloaded database:
 * https://developers.cloudflare.com/d1/observability/debug-d1/
 */
const temporary =
  /D1 DB is overloaded|Network connection lost|caused object to be reset|reset because its code was updated|Cannot resolve D1 DB due to transient issue/u;

/** Waits between tries. Together they outlast D1's 10-second overload window. */
export const RETRY_WAITS = [2000, 5000, 10_000];

/**
 * Runs a write, trying again after a temporary D1 error. D1 may have saved a
 * write it reported as failed, so the write must be safe to repeat.
 * @param write The write.
 * @returns What it returned.
 */
export async function retryD1<T>(write: () => Promise<T>): Promise<T> {
  for (const wait of RETRY_WAITS) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- each try follows the last
      return await write();
    } catch (error) {
      if (!temporary.test(String(error))) throw error;
      console.warn("Trying a D1 write again in " + wait + " ms", error);
      // oxlint-disable-next-line no-await-in-loop -- the wait is the point
      await new Promise((resolve) => {
        setTimeout(resolve, wait);
      });
    }
  }
  return await write();
}
