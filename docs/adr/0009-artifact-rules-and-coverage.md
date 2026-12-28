# Coverage judges each meeting by artifact rules plus a default

_Partly superseded by [ADR 0024](0024-no-law-citations.md): only the default
expectation of all four records remains._

The coverage view (issue #24) shows, for each meeting of a body, whether its
agenda, packet, minutes and recording were found. To tell a legal gap from a
missing courtesy copy, the law's expectations are data: an **artifact rule**
names a set of artifact types (any one meets it), a level (`required` by law,
`expected` by the body's practice, `voluntary`), a due offset in days from the
meeting's start (0 means before it), whether it must be online, the authority or
evidence behind it, and the meeting dates it covers. A rule is scoped to a
division (every body of a jurisdiction in it) or to one body, and can be limited
to one kind of jurisdiction, such as school districts. Required rules must cite
a legal authority.

Division rules apply only to bodies with a recorded legal basis (ADR 0008):
until someone has checked why a body is public, the app doesn't claim the law
requires anything of it. Every held meeting also carries the app's default
expectation of all four records (agenda and packet before the meeting, minutes
within 21 days, a recording within 7), so gaps stay visible even where the law
asks for less. Rules raise a gap to "required by law" and cite the statute; a
voluntary rule switches the default off for a body that never publishes, say,
packets. Cancelled meetings and executive sessions expect nothing. A missing
record not yet due is shown as pending, and "missing" always means "not found
online", never a violation.

Migration 0008 seeds Oregon's rules from
[the research](../research/oregon-public-meetings-law.md#proposal-recording-legal-basis-and-required-artifacts):
notice (an agenda, ORS 192.640), minutes or a recording (ORS 192.650, 21 days),
and school board video posted within 7 days for meetings from 2025-01-01 (ORS
192.655). Meeting kinds (regular, special, emergency) aren't modelled yet, so
the 24-hour special-meeting notice isn't checked.

## Considered Options

- **Only rules, no default**: accurate about the law, but the law asks for so
  little (no online posting) that a body posting nothing would look complete.
- **Hard-coded Oregon rules**: fewer tables, but per-body practice and a second
  state would need code changes, and rules couldn't change with the law's dates.
- **Rules in body extras**: ADR 0006 keeps extras for platform fields; rules
  drive queries and cite authorities, so they get a table.
