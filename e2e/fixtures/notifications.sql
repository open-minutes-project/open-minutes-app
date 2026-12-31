-- The public half of a throwaway key, so browsers can subscribe. The ingest
-- Worker publishes the real one. Applied before end-to-end tests only.
INSERT OR REPLACE INTO app_meta (key, value) VALUES
  ('push_public_key', 'BIQTU1uYt7UHwe9EHVgWJ3o8JHUUKa0-qiLiYWkmRjySNRE7dSN52SsiTU2tkeb6_HBnDln3px3bCHJJ3B8DUDM');
