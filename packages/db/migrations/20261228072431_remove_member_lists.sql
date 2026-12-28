-- Hunter decided on 2026-12-27 to stop keeping lists of members (ADR 0022).
-- Removes the only ones there were: the five people and seats that migration
-- 0005 seeded for the Clackamas County board, and links from press items to
-- people. The tables stay, empty, since the Worker being replaced still reads
-- them until the deploy finishes; a later migration can drop them.

-- The name and title given to a speaker are stored beside this link.
UPDATE transcript_speaker SET person_id = NULL WHERE person_id IS NOT NULL;

DELETE FROM press_link WHERE person_id IS NOT NULL;

DELETE FROM field_provenance
WHERE
  record_id GLOB 'person_*'
  OR record_id GLOB 'membership_*';

DELETE FROM membership;

DELETE FROM person;
