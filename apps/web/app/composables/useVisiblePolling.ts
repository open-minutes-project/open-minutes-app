/**
 * Refreshes a page's data on a fixed interval, but only while the tab is
 * visible, and once at once when the admin comes back to it (issue #144).
 * A failed refresh keeps the last data; the next one can recover.
 * @param refresh Reloads the page's data.
 * @param intervalMs How often to refresh, in milliseconds.
 */
export function useVisiblePolling(
  refresh: () => Promise<unknown>,
  intervalMs = 10_000,
): void {
  let timer: ReturnType<typeof setInterval> | undefined;

  /** Refreshes, ignoring a failure. */
  async function tick(): Promise<void> {
    try {
      await refresh();
    } catch {
      // Keep the last data; the next tick can recover.
    }
  }

  /** Stops the interval. */
  function stop(): void {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  /** Starts the interval if the tab is visible. */
  function start(): void {
    stop();
    if (document.visibilityState !== "visible") return;
    timer = setInterval(tick, intervalMs);
  }

  /** Pauses while hidden and refreshes on return. */
  function onVisibilityChange(): void {
    if (document.visibilityState === "visible") {
      void tick();
      start();
    } else {
      stop();
    }
  }

  onMounted(() => {
    start();
    document.addEventListener("visibilitychange", onVisibilityChange);
  });
  onBeforeUnmount(() => {
    stop();
    document.removeEventListener("visibilitychange", onVisibilityChange);
  });
}
