# 0018. National discovery and opt-in meeting coverage

## Decision

A directory listing identifies a government. The public finder combines the
annual Census Government Units Listing with local jurisdictions and links to
existing records. A reviewed link is one-to-one. A shared geographic division is
insufficient evidence that two governments are the same.

Use the six-digit Census unit ID across the four government sheets. Preserve a
stable local row ID, any verified division ID and reviewed links on refresh.
Keep missing entries for history and exclude them from discovery. Label dormant
units and accept requests only for active listings. Use the geographic state
code. A primary county area gives context and may cover only part of the
government. Dependent school systems can have a named parent.

Keep reference data separate from meeting imports. Listing a government creates
no jurisdiction, public body, source, sitemap record or subscription. The finder
reports tracking only where an enabled source maps to a body. One enabled
mapping says nothing about coverage of the other bodies there.

## Requests and setup

A signed-in reader may request coverage of a named body. Store this as a place
proposal with a Census target so withdrawal, private account history, role
enforcement, review and limits can be shared with existing forms. Enforce one
pending request per reader per listing in SQLite. Include tracking requests in
the reader's daily report allowance. Reader-supplied links stay private and are
never fetched by the request handler.

Admins review the requests together by place. Approval records demand. Decisions
appear in the requester's account. The setup form offers editable reference data
and shows requested bodies and links as context. The admin must select bodies
and explicitly enable a source before its first import. The server enforces that
choice. A single database batch saves the place, the reviewed link and the
request outcome. Competing attempts to link the same listing roll back. A place
can also be saved with imports off.

## Limits

The Census list describes governments and school systems. It cannot prove that a
body exists, that a particular law applies or that a website is current. The
directory excludes pension systems and territories, and coverage of tribal
governments is incomplete. Contributors can still suggest missing places. Verify
the identity, legal basis, platform, time zone and body mappings for each
requested source before activation.
