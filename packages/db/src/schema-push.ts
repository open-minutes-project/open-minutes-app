/**
 * Kysely table types for browser notifications. Part of `schema.ts`, split
 * for length.
 */
import type { Generated } from "kysely";

/** A device that gets notifications. Private to its owner. */
export interface PushDeviceTable {
  id: string;
  user_id: string;
  /** Reaches one browser, so never log it or show it. */
  endpoint: string;
  p256dh: string;
  auth: string;
  /** `YYYY-MM-DD`. */
  added_on: string;
  /** The latest local date with a notification, `YYYY-MM-DD`, or empty. */
  sent_day: Generated<string>;
  sent_count: Generated<number>;
}

/** Since when a device's news from one time zone has waited. */
export interface PushHeldTable {
  device_id: string;
  time_zone: string;
  since: string;
}

/** One UTC day's notifications, for everyone together. */
export interface PushTotalTable {
  day: string;
  sent: Generated<number>;
  failed: Generated<number>;
}
