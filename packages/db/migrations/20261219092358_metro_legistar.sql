-- Metro, the Portland area's elected regional government, read from Legistar
-- (oregonmetro.legistar.com) with the new legistar plugin: the Metro Council,
-- the Metro Policy Advisory Committee (MPAC) and the Joint Policy Advisory
-- Committee on Transportation (JPACT). Rows match what /admin/governments/new
-- would add: an OCD division minted by @pma/legal, and presumed (unverified)
-- legal bases.
--
-- Legistar's body IDs and exact names couldn't be read when this was written,
-- so title rules route meetings by the body name the plugin uses as the
-- title, and the name mappings are best guesses. Other Metro bodies are
-- skipped unread. Replace the rules with `legistar:body` ID mappings once the
-- first run's raw payloads show the IDs.
-- cspell:disable
INSERT INTO division (id, parent_id, name, census_geoid) VALUES
  ('ocd-division/country:us/state:or/region:metro', 'ocd-division/country:us/state:or', 'Metro', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO jurisdiction (
  id, division_id, name, classification, time_zone, description, url
) VALUES (
  'jurisdiction_01ma6styzeehfv6w85e7ss6e5t',
  'ocd-division/country:us/state:or/region:metro',
  'Metro',
  'regional',
  'America/Los_Angeles',
  'The elected regional government for the Portland area''s 24 cities and parts of Clackamas, Multnomah and Washington counties.',
  'https://www.oregonmetro.gov'
);

INSERT INTO body (
  id, jurisdiction_id, parent_id, name, classification, description, url
) VALUES
  (
    'body_01ma6styzkfbqsdysmbxc1cb07',
    'jurisdiction_01ma6styzeehfv6w85e7ss6e5t',
    NULL,
    'Metro Council',
    'council',
    'Metro''s governing body: a council president elected region-wide and six district councilors.',
    'https://www.oregonmetro.gov/regional-leadership/metro-council'
  ),
  (
    'body_01ma6styzmfepsxdh9gpkagvs8',
    'jurisdiction_01ma6styzeehfv6w85e7ss6e5t',
    NULL,
    'Metro Policy Advisory Committee (MPAC)',
    'committee',
    'Local elected officials and residents advising the Metro Council on growth management and land use.',
    NULL
  ),
  (
    'body_01ma6styzmfvyvg364hpvyssz2',
    'jurisdiction_01ma6styzeehfv6w85e7ss6e5t',
    NULL,
    'Joint Policy Advisory Committee on Transportation (JPACT)',
    'committee',
    'Elected officials and transportation agency leaders recommending regional transportation plans and funding to the Metro Council.',
    NULL
  );

-- ORS 192.610(5) covers bodies that make recommendations to a public body,
-- so MPAC and JPACT are presumed covered as advisory bodies.
INSERT INTO body_legal_basis (body_id, subject_kind, legal_authority_id, note) VALUES
  (
    'body_01ma6styzkfbqsdysmbxc1cb07',
    'governing_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    'Presumed: the place''s governing body, subject to the Public Meetings Law. Not yet verified.'
  ),
  (
    'body_01ma6styzmfepsxdh9gpkagvs8',
    'advisory_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    'Presumed: advises the Metro Council, so a governing body under ORS 192.610(5). Not yet verified.'
  ),
  (
    'body_01ma6styzmfvyvg364hpvyssz2',
    'advisory_body',
    'legal_authority_01m9nvzyrnf25txmwevc0kz64c',
    'Presumed: recommends to the Metro Council, so a governing body under ORS 192.610(5). Not yet verified.'
  );

INSERT INTO source (
  id, plugin_id, name, config, earliest_date, latest_date, expects_meetings, title_rules
) VALUES (
  'source_01ma6styzmetdbznac8rmjqmvr',
  'legistar',
  'Metro: Legistar',
  '{"client":"oregonmetro"}',
  '2025-01-01',
  NULL,
  1,
  '[{"titleIncludes":"Joint Policy Advisory Committee on Transportation","bodyId":"body_01ma6styzmfvyvg364hpvyssz2"},{"titleIncludes":"JPACT","bodyId":"body_01ma6styzmfvyvg364hpvyssz2"},{"titleIncludes":"Metro Policy Advisory Committee","bodyId":"body_01ma6styzmfepsxdh9gpkagvs8"},{"titleIncludes":"MPAC","bodyId":"body_01ma6styzmfepsxdh9gpkagvs8"},{"titleIncludes":"Metro Council","bodyId":"body_01ma6styzkfbqsdysmbxc1cb07"}]'
);

INSERT INTO source_body (source_id, scheme, value, body_id) VALUES
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body-name', 'oregonmetro:Metro Council', 'body_01ma6styzkfbqsdysmbxc1cb07'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body-name', 'oregonmetro:Council Work Session', 'body_01ma6styzkfbqsdysmbxc1cb07'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body-name', 'oregonmetro:Metro Policy Advisory Committee', 'body_01ma6styzmfepsxdh9gpkagvs8'),
  ('source_01ma6styzmetdbznac8rmjqmvr', 'legistar:body-name', 'oregonmetro:Joint Policy Advisory Committee on Transportation', 'body_01ma6styzmfvyvg364hpvyssz2');
-- cspell:enable
