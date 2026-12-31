/**
 * Every place the database refers to an account (ADR 0027). Exporting and
 * deleting an account both work from this list, so a feature that stores
 * something per person adds its table here. A unit test fails until it does.
 */
import {
  readActivity,
  readFavorites,
  readNewsArticles,
  readNotificationDevices,
  readPasskeys,
  readRecoveryCode,
  readSaved,
  readSavedSearches,
  readSignIns,
  readSuggestions,
  type ExportReader,
} from "./account-export-sections.ts";

/** One column that holds an account's ID. */
export interface AccountData {
  table: string;
  column: string;
  /**
   * What deleting the account does to these rows. `delete` removes them.
   * `keep` leaves them, naming an account that no longer says who it was.
   * `admin` also leaves them; only an admin's work makes them.
   */
  onDelete: "delete" | "keep" | "admin";
  /**
   * What the export says about them: a section of the file and how to read
   * it, or why they're left out, which the file repeats to the person.
   */
  inExport: { section: string; read: ExportReader } | { leftOut: string };
  /** Set when the column has no foreign key, so nothing else would notice. */
  noForeignKey?: true;
}

const ADMIN_WORK = {
  leftOut:
    "Records of running the site, such as imports and approvals, which only admins make.",
};
const CONNECTED_APPS = {
  leftOut: "Access tokens for apps and devices, which only admins connect.",
};
const PASSWORDS = {
  leftOut:
    "Password hashes and second-factor secrets, which only admins have. They could be used to sign in.",
};

/**
 * The list. `delete` rows go in this order, so put a table before any other
 * it refers to.
 */
export const ACCOUNT_DATA: readonly AccountData[] = [
  {
    table: "auth_session",
    column: "user_id",
    onDelete: "delete",
    inExport: { section: "signIns", read: readSignIns },
  },
  {
    table: "auth_passkey",
    column: "user_id",
    onDelete: "delete",
    inExport: { section: "passkeys", read: readPasskeys },
  },
  {
    table: "auth_recovery_code",
    column: "user_id",
    onDelete: "delete",
    inExport: { section: "recoveryCode", read: readRecoveryCode },
  },
  {
    table: "favorite_body",
    column: "user_id",
    onDelete: "delete",
    inExport: { section: "favorites", read: readFavorites },
  },
  {
    table: "push_device",
    column: "user_id",
    onDelete: "delete",
    inExport: {
      section: "notificationDevices",
      read: readNotificationDevices,
    },
  },
  {
    table: "saved_item",
    column: "user_id",
    onDelete: "delete",
    inExport: { section: "savedMeetingsAndMoments", read: readSaved },
  },
  {
    table: "saved_search",
    column: "user_id",
    onDelete: "delete",
    inExport: { section: "savedSearches", read: readSavedSearches },
  },
  {
    table: "auth_account",
    column: "user_id",
    onDelete: "delete",
    inExport: PASSWORDS,
  },
  {
    table: "auth_two_factor",
    column: "user_id",
    onDelete: "delete",
    inExport: PASSWORDS,
  },
  {
    table: "auth_oauth_access_token",
    column: "user_id",
    onDelete: "delete",
    inExport: CONNECTED_APPS,
  },
  {
    table: "auth_oauth_refresh_token",
    column: "user_id",
    onDelete: "delete",
    inExport: CONNECTED_APPS,
  },
  {
    table: "auth_oauth_consent",
    column: "user_id",
    onDelete: "delete",
    inExport: CONNECTED_APPS,
  },
  {
    table: "auth_oauth_client",
    column: "user_id",
    onDelete: "delete",
    inExport: CONNECTED_APPS,
  },
  {
    table: "auth_device_code",
    column: "user_id",
    onDelete: "delete",
    inExport: CONNECTED_APPS,
    noForeignKey: true,
  },
  {
    // `buildAccountDeletion` also removes wording that was never published.
    table: "proposal",
    column: "proposed_by",
    onDelete: "keep",
    inExport: { section: "suggestionsAndReports", read: readSuggestions },
  },
  {
    table: "audit_event",
    column: "actor_id",
    onDelete: "keep",
    inExport: { section: "activity", read: readActivity },
  },
  {
    table: "press_item",
    column: "added_by",
    onDelete: "keep",
    inExport: { section: "newsArticles", read: readNewsArticles },
  },
  {
    table: "press_link",
    column: "added_by",
    onDelete: "keep",
    inExport: {
      leftOut: "Which pages show each news article, which the site publishes.",
    },
  },
  {
    table: "field_provenance",
    column: "setter_id",
    onDelete: "keep",
    inExport: {
      leftOut:
        "Notes that stop imports from undoing your corrections. The corrections are under activity.",
    },
    noForeignKey: true,
  },
  {
    table: "proposal",
    column: "reviewed_by",
    onDelete: "admin",
    inExport: ADMIN_WORK,
  },
  {
    table: "mcp_plan",
    column: "user_id",
    onDelete: "admin",
    inExport: ADMIN_WORK,
  },
  {
    table: "mcp_plan",
    column: "decided_by",
    onDelete: "admin",
    inExport: ADMIN_WORK,
  },
  {
    table: "job_run",
    column: "requested_by",
    onDelete: "admin",
    inExport: ADMIN_WORK,
  },
  {
    table: "source_backfill",
    column: "requested_by",
    onDelete: "admin",
    inExport: ADMIN_WORK,
  },
  {
    table: "plugin_version",
    column: "created_by",
    onDelete: "admin",
    inExport: ADMIN_WORK,
  },
  {
    table: "transcription_worker",
    column: "created_by",
    onDelete: "admin",
    inExport: ADMIN_WORK,
    noForeignKey: true,
  },
];
