# 0021: Names on transcript speakers

## Context

Transcripts number their speakers (ADR 0017), but "Speaker 3" doesn't tell a
reader which commissioner is talking. A wrong name is worse than a number, since
it credits someone's words to a named official. Names can also harm people who
aren't officials: searching for a resident shouldn't lead to everything they
ever said at a meeting. Hunter decided on #179 that elected and appointed
officials and staff are shown by name and public commenters stay unnamed.

## Decision

- A person confirms who a speaker is at `/speakers/suggest`, which shows each
  speaker's longest remarks with links into the recording. An admin's choice
  applies at once; a contributor's is a `speakers` proposal (ADR 0012). Each is
  an audit event.
- `transcript_speaker` stores the choice for one speaker number of one
  transcript version. A redone transcript numbers its voices afresh, so its old
  names stop showing instead of landing on the wrong person.
- A choice is a name with a title, "public commenter", or only the number. The
  table refuses a name on a commenter. Someone not in the body's member list
  needs a title, and is offered at that body's other meetings afterward, which
  is how staff become known.
- Likely names come from rules over the transcript's words: the chair calls on
  someone, thanks them after, repeats their motion, or opens the meeting. Only
  the body's members that day and people named there before can be suggested.
  One cue is never enough, one-word answers count for little, and a close second
  means no name.
- Likely names show publicly, marked "(likely)", with a line saying nobody has
  checked them. They are worked out when the page is made and never stored, so
  they improve with the rules and the member lists.
- Motions and votes stay without speakers, even when everyone is named.
- Names are not part of the transcript's text, so they aren't searched. The
  meeting API returns them in `speakers`, beside the numbers.

## Measured

The rules ran on 23 labeled meetings: 4 from the evaluation (#147) and 19 from
the site, with the members of each body supplied where the site has none. They
named 62 speakers. Reading the words before and after each one's turns found no
wrong name. The rules were tuned on 11 of these meetings; the other 12, with 36
of the names, were kept apart. Nobody listened to the recordings to check. On
the three Clackamas County meetings they named 12 of the 14 members who spoke.

## Consequences

- A body without member records gets no likely names until someone has been
  named there. Only the Board of County Commissioners has member records so far.
- When the software gives two people one number, a name covers both. Marking the
  speaker "not known" goes back to the number.
- Recognizing voices across meetings would name more people, but it stores voice
  fingerprints. It needs its own decision.

## Considered options

- **Asking a language model for names.** It could use more cues, but costs money
  for each transcript, and a confident wrong name is hard to explain. The rules
  can be read and tested.
- **Storing suggestions for review only.** Safer, but most names would wait for
  an admin with little time.
