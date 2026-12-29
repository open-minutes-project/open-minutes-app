# 0021: Names on transcript speakers

## Context

Transcripts number their speakers (ADR 0017), but "Speaker 3" doesn't tell a
reader which commissioner is talking. A wrong name is worse than a number, since
it credits someone's words to a named official. Names can also harm people who
aren't officials: searching for a resident shouldn't lead to everything they
ever said at a meeting. Hunter decided on #179 that elected and appointed
officials and staff are shown by name and public commenters stay unnamed.

## Decision

- Software names speakers, with nobody acting. Naming every transcript by hand
  won't happen, and lists of members go out of date.
- **Who may be named** comes from official documents. When the ingest Worker
  checks an agenda or minutes, it notes the people named with an official title,
  and who the document says ran the meeting (`document_official`). The document
  still isn't kept (ADR 0013). A person named without a title, or with a title
  from an outside group, is left out. So is an official of another place who
  speaks in public comments.
- **Who is speaking** comes from rules over the transcript's words: the chair
  calls on someone, thanks them after, repeats their motion, or opens the
  meeting. Speech recognition misspells about one surname in five, so names
  match by sound, and the document's spelling is shown. A name that's only heard
  is never shown. One cue is never enough unless the minutes say who ran the
  meeting, one-word answers count for little, and a close second means no name.
- **Names carry over** to the same bodies' other meetings within 180 days, for
  meetings with no minutes yet. They carry only from documents and from people's
  choices, never from a worked-out name, so a mistake can't spread. Who ran a
  meeting never carries over.
- **Confidence shows** beside the name. A small check mark means the words and
  that meeting's own documents agree strongly, or a person confirmed it.
  "(likely)" means weaker signs or a carried-over name. A line above the
  transcript explains both.
- Worked-out names are never stored. They are worked out when the page is made,
  so they improve with the rules and when minutes are posted.
- A person can correct or confirm a name at `/speakers/suggest`, which shows
  each speaker's longest remarks with links into the recording. An admin's
  choice applies at once; a contributor's is a `speakers` proposal (ADR 0012).
  Each is an audit event. `transcript_speaker` stores the choice for one speaker
  number of one transcript version, since a redone transcript numbers its voices
  afresh. The table refuses a name on a public commenter.
- Motions, votes and attendance roll calls stay without speakers, even when
  everyone is named.
- Names are not part of the transcript's text, so they aren't searched. The
  meeting API returns them in `speakers`, beside the numbers.

## Measured

The rules ran on 32 labeled meetings of 5 governments, all in Oregon, with the
documents each publishes. They named 126 speakers, who said about a third of the
words: 96 with a check mark and 30 as likely. Reading the words around each
one's turns found no wrong name. That is a check of the text by its author;
nobody listened to the recordings. The rules were tuned on these same meetings,
so expect some errors elsewhere.

Without each meeting's own documents, carrying over alone named 96 speakers, and
none got a different name.

One meeting (Happy Valley) got no names: its councilors are seldom called on,
and speech recognition got most of their names wrong.

## Consequences

- Meetings imported before this have no names from their own documents until
  those are checked again, which happens only within the import's routine
  window.
- Bodies whose agendas and minutes name nobody, or are scans, get no names until
  a person gives one.
- Someone who left office can be suggested for up to 180 days, but only when the
  meeting's words call on that name.
- When the software gives two people one number, a name covers both. Marking the
  speaker "not known" goes back to the number.

## Considered options

- **Suggesting each body's members on the meeting's date.** The first version
  did this. Hunter decided on 2026-12-27 not to rely on member lists: they go
  out of date, and finding members for bodies across the country can't be done
  consistently.
- **A person confirming every name.** The second plan. Hunter decided the same
  day that manual work for every transcript won't happen.
- **Showing names that are only heard.** Of 110 names heard in testing, 24 were
  misspelled.
- **Recognizing voices across meetings.** It would name more people, but stores
  voice fingerprints. Dropped.
- **Asking a language model for names.** It could use more cues, but costs money
  for each transcript, and a confident wrong name is hard to explain. The rules
  can be read and tested.
