# 0027. People can export and delete their account

## Context

Accounts can be created without asking us (ADR 0026), so people must be able to
leave without asking us too (#329). Two things get in the way. `audit_event` is
append-only and names who acted, and `proposal` must name who proposed. Both are
part of how published corrections are explained.

## Decision

- **One list drives both.** `ACCOUNT_DATA` in `packages/db/src/account-data.ts`
  names every column that holds an account's ID, what deleting does to its rows,
  and what the export says about them. A unit test compares it with the migrated
  schema, so a feature that stores something per person can't forget to.
- **Deletion is immediate and one D1 batch.** There is no waiting period,
  because we couldn't reach the person to remind them.
- **The row goes unless something refers to it.** Otherwise it stays with its
  random ID, the name "Deleted account" and a placeholder address, and
  `deleted_at` is set. Nobody can sign in to it. The ID can't change, because
  audit events name it, but it never said anything about the person.
- **Published wording stays; the rest goes.** A published correction's note is
  in the audit trail, which can't be edited, and is part of the public record.
  Pending suggestions are withdrawn, and suggestions that were never published
  lose their wording. An approved tracking request keeps the public body it
  names, since an admin may be setting it up, but not the person's note.
- **An audit event records a deletion only when the row stays**, since the event
  itself refers to the row. `account_deletion` records every deletion, by ID
  alone.
- **A restored backup can't undo a deletion.** The ingest Worker deletes any
  account in `account_deletion` that is back, every hour. A restore replaces
  that table too, so save it first
  ([administration](../administration.md#restoring-the-database)). #284 will
  keep a protected copy outside D1.
- **Email updates are a separate choice.** They're stored by address and don't
  need an account, so the confirmation page offers to stop them.
- **Both take a sign-in from the last 10 minutes.** Admins can export, but their
  accounts are unmade by script, never here.

## Consequences

- The export repeats why each secret or internal table is left out, from the
  same list.
- A new table that refers to `auth_user` needs an entry before its migration
  passes tests. Rows marked `delete` go in the order listed.
- Anything that looks for accounts by what they lack, such as the hourly cleanup
  of unfinished ones, must skip rows with `deleted_at`.
- Backups keep deleted data for up to 30 days, which is D1's Time Travel window.
