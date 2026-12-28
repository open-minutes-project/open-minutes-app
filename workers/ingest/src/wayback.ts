/**
 * The Internet Archive's copies of records. The site keeps no copies of its
 * own (Hunter, 2026-12-14), so each record links the publisher's file and
 * the Wayback Machine's snapshot. Links without a snapshot are looked up, and
 * the Wayback Machine is asked to save the live ones it lacks (Save Page Now,
 * https://web.archive.org/save), then looked up again a day later.
 */
import {
  dueArchiveLookups,
  recordArchiveLookup,
  type ArchiveLookup,
  type Db,
} from "@pma/db";
import { systemClock, type Clock, type PluginFetch } from "@pma/source-sdk";

import { requestArchiveSave } from "./save-page-now.ts";

/** Lookups per hourly run. */
const LOOKUPS_PER_RUN = 60;

/** Days before a link without a snapshot is looked up again. */
const RETRY_ARCHIVE_MS = 30 * 86_400_000;

/**
 * How long after a save request the snapshot is looked for, or a refused save
 * is asked for again.
 */
const AFTER_SAVE_MS = 86_400_000;

/** Saves per run, without and with archive.org keys. */
const SAVES_PER_RUN = { anonymous: 3, keyed: 30 };

/**
 * Least gap between save requests. What archive.org limits is captures
 * running at once: on 2026-12-28 it refused a signed-in fourth save 13
 * seconds into a run (429, `error:user-session-limit`, `Retry-After: 300`).
 * A capture takes up to 2 minutes but usually well under one, so three a
 * minute keeps about three running. That's also within the per-minute limits
 * reported for signed-in accounts (7 to 12, depending on the source).
 */
const SAVE_INTERVAL_MS = 20_000;

/** How long lookups may take, waits included, without a `deadline`. */
const LOOKUPS_BUDGET_MS = 9 * 60_000;

/** Failed saves in a row that end the run: archive.org is having trouble. */
const MAX_FAILURES_IN_A_ROW = 3;

/**
 * Hosts the Wayback Machine isn't asked to save: recording players, which it
 * can't capture usefully and the site never keeps (no video, Hunter
 * 2026-12-13).
 */
const NO_SAVE_HOST = /(?:^|\.)(?:youtube\.com|youtu\.be|zoom\.us)$/u;

/** What the job needs. */
export interface WaybackDeps {
  db: Db;
  fetch: PluginFetch;
  /** archive.org S3-style keys, `access:secret`, for higher save limits. */
  archiveKeys?: string | undefined;
  /** Clock and timer for spacing saves; defaults to the real one. */
  clock?: Clock | undefined;
  /** When to start no more lookups or saves, by `clock`. */
  deadline?: number | undefined;
}

/** What a run did. */
export interface WaybackSummary {
  /** Snapshots found. */
  archived: number;
  /** Saves asked for. */
  saveRequests: number;
  errors: { url: string; message: string }[];
}

/**
 * Finds the Wayback Machine's snapshot of a URL.
 * @param fetch The polite fetch.
 * @param url The link.
 * @returns The snapshot's URL, or null if there's none.
 */
export async function findArchiveSnapshot(
  fetch: PluginFetch,
  url: string,
): Promise<string | null> {
  const response = await fetch(
    `https://archive.org/wayback/available?url=${encodeURIComponent(url)}`,
  );
  if (!response.ok) throw new Error(`archive.org answered ${response.status}`);
  const body = (await response.json()) as {
    archived_snapshots?: { closest?: { available?: boolean; url?: string } };
  };
  const closest = body.archived_snapshots?.closest;
  if (!closest?.available || !closest.url) return null;
  return closest.url.replace(/^http:/u, "https:");
}

/**
 * Whether to ask for a save: the link works, isn't a recording, and hasn't
 * been asked for already (a save that found nothing isn't repeated).
 * @param link The lookup.
 * @returns True to ask.
 */
function shouldSave(link: ArchiveLookup): boolean {
  if (link.status === "broken" || link.requestedAt !== null) return false;
  return !NO_SAVE_HOST.test(new URL(link.url).hostname);
}

/** What came of trying to save a link. */
interface SaveAttempt {
  /** Null when the request was accepted, else why it wasn't. */
  error: string | null;
  /** Whether to ask for more saves this run. */
  goOn: boolean;
}

/** Asks for one run's saves, spaced out and within its time budget. */
class Saver {
  readonly #deps: WaybackDeps;
  readonly #clock: Clock;
  readonly #deadline: number;
  #left: number;
  #nextAt = 0;
  #failuresInARow = 0;

  /**
   * @param deps What the job runs against.
   * @param clock Clock and timer.
   */
  constructor(deps: WaybackDeps, clock: Clock) {
    this.#deps = deps;
    this.#clock = clock;
    this.#deadline = deps.deadline ?? clock.now() + LOOKUPS_BUDGET_MS;
    this.#left = deps.archiveKeys
      ? SAVES_PER_RUN.keyed
      : SAVES_PER_RUN.anonymous;
  }

  /**
   * Whether the run's time is up.
   * @returns True to stop.
   */
  get outOfTime(): boolean {
    return this.#clock.now() >= this.#deadline;
  }

  /**
   * Asks for a save in its turn, waiting out rate limits that fit in the run.
   * @param url The link.
   * @returns What came of it, or null if the run has no saves or time left
   *   to ask.
   */
  async save(url: string): Promise<SaveAttempt | null> {
    if (this.#left <= 0) return null;
    let limited: string | null = null;
    // oxlint-disable-next-line no-await-in-loop -- as below
    while (await this.#waitForTurn()) {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time is polite
      const answer = await requestArchiveSave(
        this.#deps.fetch,
        url,
        this.#deps.archiveKeys,
        () => this.#clock.now(),
      );
      if (answer.outcome === "accepted") {
        this.#left -= 1;
        this.#failuresInARow = 0;
        return { error: null, goOn: true };
      }
      if (answer.outcome !== "limited") {
        this.#failuresInARow += 1;
        const goOn =
          answer.outcome === "failed" &&
          this.#failuresInARow < MAX_FAILURES_IN_A_ROW;
        return { error: answer.message, goOn };
      }
      limited = answer.message;
      this.#nextAt = Math.max(this.#nextAt, this.#clock.now() + answer.waitMs);
    }
    return limited === null ? null : { error: limited, goOn: false };
  }

  /**
   * Waits until the next save may be asked for.
   * @returns False, without waiting, if that's past the run's deadline.
   */
  async #waitForTurn(): Promise<boolean> {
    const now = this.#clock.now();
    const at = Math.max(now, this.#nextAt);
    if (at >= this.#deadline) return false;
    if (at > now) await this.#clock.sleep(at - now);
    this.#nextAt = at + SAVE_INTERVAL_MS;
    return true;
  }
}

/**
 * Looks up one link's snapshot, asking for a save if there's none.
 * @param deps What the job runs against.
 * @param saver The run's saves.
 * @param link The link.
 * @param now The run's time.
 * @returns The snapshot found, and what came of the save, if one was wanted;
 *   or null if a save is wanted but has to wait for the next run.
 */
async function lookUp(
  deps: WaybackDeps,
  saver: Saver,
  link: ArchiveLookup,
  now: Date,
): Promise<{ archiveUrl: string | null; save: SaveAttempt | null } | null> {
  const archiveUrl = await findArchiveSnapshot(deps.fetch, link.url);
  const wanted = !archiveUrl && shouldSave(link);
  const save = wanted ? await saver.save(link.url) : null;
  if (wanted && !save) return null;
  await recordArchiveLookup(
    deps.db,
    link.url,
    {
      archiveUrl,
      requested: save !== null && save.error === null,
      saveError: save?.error ?? null,
    },
    now.toISOString(),
  );
  return { archiveUrl, save };
}

/**
 * Looks up due links' snapshots, asking for saves of the ones without. Links
 * it doesn't get to stay due for the next run.
 * @param deps What the job runs against.
 * @param now The current time.
 * @returns What it did.
 */
export async function runArchiveLookups(
  deps: WaybackDeps,
  now: Date,
): Promise<WaybackSummary> {
  const summary: WaybackSummary = { archived: 0, saveRequests: 0, errors: [] };
  const saver = new Saver(deps, deps.clock ?? systemClock);
  const at = now.getTime();
  const due = await dueArchiveLookups(
    deps.db,
    {
      lookedUpBefore: new Date(at - RETRY_ARCHIVE_MS).toISOString(),
      savedLookupBefore: new Date(at - AFTER_SAVE_MS).toISOString(),
    },
    LOOKUPS_PER_RUN,
  );
  for (const link of due) {
    if (saver.outOfTime) break;
    try {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time is polite
      const done = await lookUp(deps, saver, link, now);
      if (!done) break;
      if (done.archiveUrl) summary.archived += 1;
      if (!done.save) continue;
      if (done.save.error === null) summary.saveRequests += 1;
      else summary.errors.push({ url: link.url, message: done.save.error });
      if (!done.save.goOn) break;
    } catch (error) {
      summary.errors.push({
        url: link.url,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return summary;
}
