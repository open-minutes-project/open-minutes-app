-- Extra bodies for the public body directory's pagination and dissolved
-- states. Applied to the local database before end-to-end tests only.
INSERT OR IGNORE INTO body (
  id, jurisdiction_id, name, classification, dissolution_date
) VALUES
  ('body_01kcfedjc0ehsatgeevxc31dth', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 01', 'board', NULL),
  ('body_01kcfedjc1f59bbz32dp7tjdm8', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 02', 'board', NULL),
  ('body_01kcfedjc2e31b0m5yds9wbpn7', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 03', 'board', NULL),
  ('body_01kcfedjc3f7xvbg503nw6yck2', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 04', 'board', NULL),
  ('body_01kcfedjc4etprykv6021n5jks', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 05', 'board', NULL),
  ('body_01kcfedjc5ff4svvfbggvhn4v4', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 06', 'board', NULL),
  ('body_01kcfedjc6frwbf1mtv9wtvspw', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 07', 'board', NULL),
  ('body_01kcfedjc7f5m936xdbj89baf3', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 08', 'board', NULL),
  ('body_01kcfedjc8e4q8cake406ca6zr', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 09', 'board', NULL),
  ('body_01kcfedjc9fdnsfdnyw9468y0d', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 10', 'board', NULL),
  ('body_01kcfedjcaee3b036442jymtcd', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 11', 'board', NULL),
  ('body_01kcfedjcbf3xafqf6sbnr2p8e', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 12', 'board', NULL),
  ('body_01kcfedjccftfs1vbd8qgptxb2', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 13', 'board', NULL),
  ('body_01kcfedjcdfrwb569pr4by5mqg', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 14', 'board', NULL),
  ('body_01kcfedjceegdapa9ftqe6v6rr', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 15', 'board', NULL),
  ('body_01kcfedjcfegb8gzrmg1p6mt7w', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 16', 'board', NULL),
  ('body_01kcfedjcgfeqby9mhbsk0n0p5', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 17', 'board', NULL),
  ('body_01kcfedjcheryb3eake9a5mw01', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 18', 'board', NULL),
  ('body_01kcfedjcjf6zr8d01a481kt91', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 19', 'board', NULL),
  ('body_01kcfedjckf3n80jqa0ff84nv3', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 20', 'board', NULL),
  ('body_01kcfedjcme7xsfxrdvg47qqe4', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 21', 'board', NULL),
  ('body_01kcfedjcnfjdbz7nyme8s0v7x', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 22', 'board', NULL),
  ('body_01kcfedjcpfhmtwgf38pv7v4pz', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 23', 'board', NULL),
  ('body_01kcfedjcqfnks02fx6bwnf6d2', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 24', 'board', NULL),
  ('body_01kcfedjcrfs2bp8fj64525tbx', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 25', 'board', NULL),
  ('body_01kcfedjcsebarhwb31asygras', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Directory Board 26', 'board', NULL),
  ('body_01kcfedjctesgrfwe4n7gxqrfj', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Former Board 01', 'board', '2020-06-30'),
  ('body_01kcfedjcvfa8t18eprpa6j9sg', 'jurisdiction_01m9nvzyrmf25txmqrqmgdywqe', 'ZZ E2E Former Board 02', 'board', '2021-06-30');
