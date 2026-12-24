-- cspell:disable
-- Maps Metro's Legistar bodies by ID, read from
-- webapi.legistar.com/v1/oregonmetro/bodies on 2026-12-19, and drops the
-- title rules 20261219092358_metro_legistar.sql guessed with: Legistar names
-- the council's bodies "Council meeting", "Council work session" and so on,
-- which the "Metro Council" rule never matched.
--
-- The council meets as four Legistar bodies: 138 Council meeting, 185 Council
-- work session, 184 Council retreat and 189 Executive Session. Other Metro
-- bodies (MERC, MTAC, TPAC, SHS RPOC and their subcommittees) stay unmapped.
UPDATE source SET title_rules = '[]'
WHERE id = 'source_01ma6styzmetdbznac8rmjqmvr';

DELETE FROM source_body WHERE source_id = 'source_01ma6styzmetdbznac8rmjqmvr';

INSERT INTO source_body (source_id, scheme, value, body_id) VALUES
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body', 'oregonmetro:138', 'body_01ma6styzkfbqsdysmbxc1cb07'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body', 'oregonmetro:185', 'body_01ma6styzkfbqsdysmbxc1cb07'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body', 'oregonmetro:184', 'body_01ma6styzkfbqsdysmbxc1cb07'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body', 'oregonmetro:189', 'body_01ma6styzkfbqsdysmbxc1cb07'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body', 'oregonmetro:187', 'body_01ma6styzmfepsxdh9gpkagvs8'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body', 'oregonmetro:140', 'body_01ma6styzmfvyvg364hpvyssz2');
-- cspell:enable
