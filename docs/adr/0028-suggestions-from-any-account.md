# 0028. Any account can name speakers and report wrong links

## Context

Only contributors, whom an admin picks, could suggest changes (ADR 0012). Few
people ask for that, while many notice a wrong name or a dead link. ADR 0012
kept readers out because one admin reviews everything, and because anyone can
make an account. It said this could be relaxed later. #336 asks for that.

## Decision

- **Two kinds are open to every account.** Readers may suggest who a
  transcript's speakers are (`suggest:speakers`) and report a record's wrong
  link (`suggest:link`). Everything else still takes a contributor (`propose`).
  Both are small, easy to check, and each belongs to one record.
- **Nothing changes before an admin approves it.** The public page, the APIs,
  feeds and search show no trace of a waiting suggestion.
- **Readers have lower limits:** 10 suggestions a day, 10 waiting at once, and 5
  speakers in each. Contributors keep 50 a day and 25 waiting. One SQL statement
  checks the limit and saves, so many requests at once can't get past it.
- **An admin can stop readers' suggestions** with a button on `/review`. It
  takes effect at once and leaves contributors alone. It's in the database
  (`app_meta`), not a deployment setting, because it's for when suggestions
  arrive faster than anyone can read them.
- **The queue says who sent each one** by the role they had then
  (`proposal.proposer_role`), and filters by it. A later promotion doesn't
  change what a suggestion was.
- **Reports of the same link are decided together.** The reviewer sees every
  suggested address and picks one, types another, marks the reports as handled
  or rejects them.
- **We never open a suggested address before approval.** The reviewer sees
  whether we know the site: a government address or a platform we import from.
  Without an address, the report asks the next link check to look at the link we
  already have.
- **An approved link is locked** in `field_provenance` as `source_url`, so
  imports keep it. The importer still finds the record by the publisher's own
  address, and records that address as the pending value.
- **History names a role, never a person**, and never quotes a link report.
  Reports are written to the admin, not for publication.
- **Wording that names a member of the public can be removed.** Rejecting with
  "Reject and remove wording" erases the names and the note, since ADR 0021
  leaves public commenters unnamed.
- **Outcomes appear on `/account`.** Readers aren't emailed, since many accounts
  have no address (ADR 0026).

## Consequences

- This replaces ADR 0012's rule that readers can only report problems, and ADR
  0021's that only contributors suggest names.
- More arrives in one admin's queue. The limits and the switch bound it.
- When an approved link leads to a different recording, a transcript made from
  the old one stays until an admin transcribes the meeting again. The review
  page warns about this.
- If the publisher later fixes its own link, ours stays until an admin changes
  it, as with any locked field.
