-- Real sources (issues #20, #25, #26, #27), and per-source date limits.
--
-- earliest_date bounds every run and is where a source's first run starts
-- (its backfill). latest_date ends a source that only covers the past, so
-- Happy Valley's Document Library and portal sources never overlap.

ALTER TABLE source ADD COLUMN earliest_date TEXT CHECK (earliest_date IS NULL OR date(earliest_date) = earliest_date);
ALTER TABLE source ADD COLUMN latest_date TEXT CHECK (latest_date IS NULL OR date(latest_date) = latest_date);

-- Meetings of bodies a source doesn't map (such as district committees the
-- app doesn't track) are skipped, not failed.
-- 0 exempts a source from robots.txt, an owner's decision for public
-- records behind a vendor's blanket bot block. Rate limits and the app's
-- User-Agent still apply.
ALTER TABLE source ADD COLUMN obey_robots INTEGER NOT NULL DEFAULT 1 CHECK (obey_robots IN (0, 1));

ALTER TABLE import_run ADD COLUMN meetings_skipped INTEGER NOT NULL DEFAULT 0;

-- Settings come from each plugin's README. Clackamas County history before
-- 2025 and NCSD before 2025 are left to the archive backfill. NCSD has no
-- YouTube matching: YouTube's robots.txt disallows the channel feed. Happy
-- Valley's portal robots.txt disallows every bot (Diligent's blanket bot
-- block list); the owner chose to read these public records anyway
-- (2026-12-12), so its two sources don't obey it. Sources that often list
-- nothing for weeks (and the Document Library, which lists nothing once its
-- backfill is done) don't expect meetings, so an empty run isn't an alert.
-- cspell:disable
INSERT INTO source (id, plugin_id, name, config, earliest_date, latest_date, obey_robots, expects_meetings) VALUES
  ('source_01m9p2hwsaf1w89wtypbqdrsj0', 'clackamas-county', 'Clackamas County: BCC business meetings', '{"listing":"/meetings/bcc/business","body":"bcc"}', '2025-01-01', NULL, 1, 1),
  ('source_01m9p2hwshf8xvax8eazfq8svt', 'clackamas-county', 'Clackamas County: BCC policy sessions', '{"listing":"/meetings/bcc/presentation","body":"bcc"}', '2025-01-01', NULL, 1, 1),
  ('source_01m9p2hwshefz8qg41aw597n3q', 'clackamas-county', 'Clackamas County: BCC issues and updates', '{"listing":"/meetings/bcc/issues","body":"bcc"}', '2025-01-01', NULL, 1, 1),
  ('source_01m9p2hwshe29vkg36q3t3t62n', 'clackamas-county', 'Clackamas County: BCC land use hearings', '{"listing":"/meetings/bcc/landuse","body":"bcc"}', '2025-01-01', NULL, 1, 0),
  ('source_01m9p2hwsheyatn14ev3dce6r0', 'clackamas-county', 'Clackamas County: other BCC meetings', '{"listing":"/meetings/bcc/other","body":"bcc"}', '2025-01-01', NULL, 1, 0),
  ('source_01m9p2hwsher3vjqexnhsvhx0n', 'clackamas-county', 'Clackamas County: C4', '{"listing":"/meetings/c4/c4meetings","body":"c4"}', '2025-01-01', NULL, 1, 1),
  ('source_01m9p2hwshfjbrnwv2af0xfaxc', 'clackamas-county', 'Clackamas County: C4 Metro Subcommittee', '{"listing":"/meetings/c4/metro","body":"c4-metro"}', '2025-01-01', NULL, 1, 0),
  ('source_01m9p2hwshet7b32avpsafxm68', 'diligent-community', 'Happy Valley: Document Library (2024 to July 2025)', '{"baseUrl":"https://happyvalleyor.community.highbond.com","library":[{"path":"2024/City Council","meetingType":22,"times":{"default":"18:00","work":"18:00","regular":"19:00"},"ignore":["2024 Zoom Links.pdf"]},{"path":"2024/Planning Commission","meetingType":50,"times":{"default":"18:00"}},{"path":"2024/Urban Renewal Agency","meetingType":23,"times":{"default":"19:00"}},{"path":"2025/City Council","meetingType":22,"times":{"default":"18:00","work":"18:00","regular":"19:00"},"ignore":["2025 Zoom Links.pdf"]},{"path":"2025/Planning Commission","meetingType":50,"times":{"default":"18:00"}},{"path":"2025/Urban Renewal Agency","meetingType":23,"times":{"default":"19:00"}}]}', '2024-01-01', '2025-07-31', 0, 0),
  ('source_01m9p2hwshezk8gsnfdyv8cv1x', 'diligent-community', 'Happy Valley: portal meetings (August 2025 on)', '{"baseUrl":"https://happyvalleyor.community.highbond.com","meetingTypes":[22,23,50]}', '2025-08-01', NULL, 0, 1),
  ('source_01m9p2hwsne5tapcn1z89ns28e', 'boardbook', 'North Clackamas School District: BoardBook', '{"organization":1564,"bodyRules":[{"titleIncludes":"Budget Committee","bodies":["budget-committee"]}]}', '2025-01-01', NULL, 1, 1);

INSERT INTO source_body (source_id, scheme, value, body_id) VALUES
  ('source_01m9p2hwsaf1w89wtypbqdrsj0', 'clackamas-county:body', 'bcc', 'body_01m9nvzyrnf25txmsjrdjbrec4'),
  ('source_01m9p2hwsaf1w89wtypbqdrsj0', 'clackamas-county:body', 'housing-authority', 'body_01m9nvzyrnf25txmtaj79548ze'),
  ('source_01m9p2hwsaf1w89wtypbqdrsj0', 'clackamas-county:body', 'wes', 'body_01m9nvzyrnf25txmtyh202t3j0'),
  ('source_01m9p2hwsaf1w89wtypbqdrsj0', 'clackamas-county:body', 'ncprd', 'body_01m9nvzyrnf25txmtjp6wyk7nx'),
  ('source_01m9p2hwsaf1w89wtypbqdrsj0', 'clackamas-county:body', 'c4', 'body_01m9nvzyrnf25txmswqc4cgag2'),
  ('source_01m9p2hwsaf1w89wtypbqdrsj0', 'clackamas-county:body', 'c4-metro', 'body_01m9nvzyrnf25txmt2sdg2fxjy'),
  ('source_01m9p2hwshf8xvax8eazfq8svt', 'clackamas-county:body', 'bcc', 'body_01m9nvzyrnf25txmsjrdjbrec4'),
  ('source_01m9p2hwshf8xvax8eazfq8svt', 'clackamas-county:body', 'housing-authority', 'body_01m9nvzyrnf25txmtaj79548ze'),
  ('source_01m9p2hwshf8xvax8eazfq8svt', 'clackamas-county:body', 'wes', 'body_01m9nvzyrnf25txmtyh202t3j0'),
  ('source_01m9p2hwshf8xvax8eazfq8svt', 'clackamas-county:body', 'ncprd', 'body_01m9nvzyrnf25txmtjp6wyk7nx'),
  ('source_01m9p2hwshf8xvax8eazfq8svt', 'clackamas-county:body', 'c4', 'body_01m9nvzyrnf25txmswqc4cgag2'),
  ('source_01m9p2hwshf8xvax8eazfq8svt', 'clackamas-county:body', 'c4-metro', 'body_01m9nvzyrnf25txmt2sdg2fxjy'),
  ('source_01m9p2hwshefz8qg41aw597n3q', 'clackamas-county:body', 'bcc', 'body_01m9nvzyrnf25txmsjrdjbrec4'),
  ('source_01m9p2hwshefz8qg41aw597n3q', 'clackamas-county:body', 'housing-authority', 'body_01m9nvzyrnf25txmtaj79548ze'),
  ('source_01m9p2hwshefz8qg41aw597n3q', 'clackamas-county:body', 'wes', 'body_01m9nvzyrnf25txmtyh202t3j0'),
  ('source_01m9p2hwshefz8qg41aw597n3q', 'clackamas-county:body', 'ncprd', 'body_01m9nvzyrnf25txmtjp6wyk7nx'),
  ('source_01m9p2hwshefz8qg41aw597n3q', 'clackamas-county:body', 'c4', 'body_01m9nvzyrnf25txmswqc4cgag2'),
  ('source_01m9p2hwshefz8qg41aw597n3q', 'clackamas-county:body', 'c4-metro', 'body_01m9nvzyrnf25txmt2sdg2fxjy'),
  ('source_01m9p2hwshe29vkg36q3t3t62n', 'clackamas-county:body', 'bcc', 'body_01m9nvzyrnf25txmsjrdjbrec4'),
  ('source_01m9p2hwshe29vkg36q3t3t62n', 'clackamas-county:body', 'housing-authority', 'body_01m9nvzyrnf25txmtaj79548ze'),
  ('source_01m9p2hwshe29vkg36q3t3t62n', 'clackamas-county:body', 'wes', 'body_01m9nvzyrnf25txmtyh202t3j0'),
  ('source_01m9p2hwshe29vkg36q3t3t62n', 'clackamas-county:body', 'ncprd', 'body_01m9nvzyrnf25txmtjp6wyk7nx'),
  ('source_01m9p2hwshe29vkg36q3t3t62n', 'clackamas-county:body', 'c4', 'body_01m9nvzyrnf25txmswqc4cgag2'),
  ('source_01m9p2hwshe29vkg36q3t3t62n', 'clackamas-county:body', 'c4-metro', 'body_01m9nvzyrnf25txmt2sdg2fxjy'),
  ('source_01m9p2hwsheyatn14ev3dce6r0', 'clackamas-county:body', 'bcc', 'body_01m9nvzyrnf25txmsjrdjbrec4'),
  ('source_01m9p2hwsheyatn14ev3dce6r0', 'clackamas-county:body', 'housing-authority', 'body_01m9nvzyrnf25txmtaj79548ze'),
  ('source_01m9p2hwsheyatn14ev3dce6r0', 'clackamas-county:body', 'wes', 'body_01m9nvzyrnf25txmtyh202t3j0'),
  ('source_01m9p2hwsheyatn14ev3dce6r0', 'clackamas-county:body', 'ncprd', 'body_01m9nvzyrnf25txmtjp6wyk7nx'),
  ('source_01m9p2hwsheyatn14ev3dce6r0', 'clackamas-county:body', 'c4', 'body_01m9nvzyrnf25txmswqc4cgag2'),
  ('source_01m9p2hwsheyatn14ev3dce6r0', 'clackamas-county:body', 'c4-metro', 'body_01m9nvzyrnf25txmt2sdg2fxjy'),
  ('source_01m9p2hwsher3vjqexnhsvhx0n', 'clackamas-county:body', 'bcc', 'body_01m9nvzyrnf25txmsjrdjbrec4'),
  ('source_01m9p2hwsher3vjqexnhsvhx0n', 'clackamas-county:body', 'housing-authority', 'body_01m9nvzyrnf25txmtaj79548ze'),
  ('source_01m9p2hwsher3vjqexnhsvhx0n', 'clackamas-county:body', 'wes', 'body_01m9nvzyrnf25txmtyh202t3j0'),
  ('source_01m9p2hwsher3vjqexnhsvhx0n', 'clackamas-county:body', 'ncprd', 'body_01m9nvzyrnf25txmtjp6wyk7nx'),
  ('source_01m9p2hwsher3vjqexnhsvhx0n', 'clackamas-county:body', 'c4', 'body_01m9nvzyrnf25txmswqc4cgag2'),
  ('source_01m9p2hwsher3vjqexnhsvhx0n', 'clackamas-county:body', 'c4-metro', 'body_01m9nvzyrnf25txmt2sdg2fxjy'),
  ('source_01m9p2hwshfjbrnwv2af0xfaxc', 'clackamas-county:body', 'bcc', 'body_01m9nvzyrnf25txmsjrdjbrec4'),
  ('source_01m9p2hwshfjbrnwv2af0xfaxc', 'clackamas-county:body', 'housing-authority', 'body_01m9nvzyrnf25txmtaj79548ze'),
  ('source_01m9p2hwshfjbrnwv2af0xfaxc', 'clackamas-county:body', 'wes', 'body_01m9nvzyrnf25txmtyh202t3j0'),
  ('source_01m9p2hwshfjbrnwv2af0xfaxc', 'clackamas-county:body', 'ncprd', 'body_01m9nvzyrnf25txmtjp6wyk7nx'),
  ('source_01m9p2hwshfjbrnwv2af0xfaxc', 'clackamas-county:body', 'c4', 'body_01m9nvzyrnf25txmswqc4cgag2'),
  ('source_01m9p2hwshfjbrnwv2af0xfaxc', 'clackamas-county:body', 'c4-metro', 'body_01m9nvzyrnf25txmt2sdg2fxjy'),
  ('source_01m9p2hwshet7b32avpsafxm68', 'diligent-community:meeting-type', '22', 'body_01m9nvzyrnf25txmv53yycr8b6'),
  ('source_01m9p2hwshet7b32avpsafxm68', 'diligent-community:meeting-type', '23', 'body_01m9nvzyrnf25txmvpk6b1n0gw'),
  ('source_01m9p2hwshet7b32avpsafxm68', 'diligent-community:meeting-type', '50', 'body_01m9nvzyrnf25txmvetq8zmkp0'),
  ('source_01m9p2hwshet7b32avpsafxm68', 'diligent-community:body-name', 'City Council', 'body_01m9nvzyrnf25txmv53yycr8b6'),
  ('source_01m9p2hwshet7b32avpsafxm68', 'diligent-community:body-name', 'Urban Renewal Agency', 'body_01m9nvzyrnf25txmvpk6b1n0gw'),
  ('source_01m9p2hwshet7b32avpsafxm68', 'diligent-community:body-name', 'Planning Commission', 'body_01m9nvzyrnf25txmvetq8zmkp0'),
  ('source_01m9p2hwshezk8gsnfdyv8cv1x', 'diligent-community:meeting-type', '22', 'body_01m9nvzyrnf25txmv53yycr8b6'),
  ('source_01m9p2hwshezk8gsnfdyv8cv1x', 'diligent-community:meeting-type', '23', 'body_01m9nvzyrnf25txmvpk6b1n0gw'),
  ('source_01m9p2hwshezk8gsnfdyv8cv1x', 'diligent-community:meeting-type', '50', 'body_01m9nvzyrnf25txmvetq8zmkp0'),
  ('source_01m9p2hwshezk8gsnfdyv8cv1x', 'diligent-community:body-name', 'City Council', 'body_01m9nvzyrnf25txmv53yycr8b6'),
  ('source_01m9p2hwshezk8gsnfdyv8cv1x', 'diligent-community:body-name', 'Urban Renewal Agency', 'body_01m9nvzyrnf25txmvpk6b1n0gw'),
  ('source_01m9p2hwshezk8gsnfdyv8cv1x', 'diligent-community:body-name', 'Planning Commission', 'body_01m9nvzyrnf25txmvetq8zmkp0'),
  ('source_01m9p2hwsne5tapcn1z89ns28e', 'boardbook:body', '1564', 'body_01m9nvzyrnf25txmvrys5agerp');
-- cspell:enable
