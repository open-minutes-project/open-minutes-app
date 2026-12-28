# Each body records its legal basis as citations, not a flag

_Superseded by [ADR 0024](0024-no-law-citations.md): the site no longer records
law citations._

A body is tracked because a law makes its meetings public, so that reason is
data. **Legal authorities** are citable provisions (`ORS 192.610(5)`,
`ORS 457.045(3)`), one row each per state division, with a kind
(`open_meetings_act`, `executive_session`, `enabling`, `recording`,
`retention`), a link to the official text and the dates it was in force. A
body's **legal basis** is zero or more `body_legal_basis` rows, each naming how
the body is subject (`governing_body`, `advisory_body`, `subcommittee`,
`acting_body`, `declared`), the authority it rests on, and for an acting body
the body whose members sit as it (the county board sitting as the Housing
Authority). A body that declares itself subject in its own rules, like C4 in its
bylaws, cites the evidence URL instead of a statute; every row needs one or the
other. Each row records when it was last checked and any part not verified.

No rows means the basis hasn't been researched yet, not that the body is exempt.
This follows the proposal in
[docs/research/oregon-public-meetings-law.md](../research/oregon-public-meetings-law.md#proposal-recording-legal-basis-and-required-artifacts),
sections 1 and 2. `legal_authority` takes a new TypeID prefix,
`legal_authority`. Executive session citations on meetings (a
`meeting_closed_authority` join) arrive with meetings in #15, and coverage rules
(`artifact_rule`) with the coverage view.

## Considered Options

- **A boolean "subject to open meeting law"**: can't say why, so it can't be
  checked, and can't tell a governing body from one acting through another.
- **Free text on the body**: readable, but can't be shared between bodies, can't
  drive coverage rules, and can't be updated when a statute is amended.
- **Extras JSON**: ADR 0006 keeps extras for platform fields; legal facts drive
  queries, so they get tables.
