-- People and their seats on bodies (issue #16), Popolo-style per ADR 0001.
-- Per-field provenance for both uses field_provenance (ADR 0006).

-- An individual who serves on, or appears before, a body.
CREATE TABLE person (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'person_[0-7]*'),
  name TEXT NOT NULL,
  -- For sorting lists, such as "Roberts, Craig".
  sort_name TEXT,
  -- An official page about the person.
  url TEXT,
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- A person's seat on a body for a span of time. A new role (member to
-- chair) is a new membership, so history is kept. Dates may be partial.
CREATE TABLE membership (
  id TEXT PRIMARY KEY NOT NULL CHECK (id GLOB 'membership_[0-7]*'),
  person_id TEXT NOT NULL REFERENCES person (id),
  body_id TEXT NOT NULL REFERENCES body (id),
  -- As the body names it, such as "Chair" or "Commissioner".
  role TEXT NOT NULL,
  -- The jurisdiction the person represents, when not the body's own (a city
  -- councilor on C4).
  on_behalf_of_id TEXT REFERENCES jurisdiction (id),
  start_date TEXT,
  -- Null while the person still holds the seat.
  end_date TEXT CHECK (
    end_date IS NULL OR start_date IS NULL OR end_date >= start_date
  ),
  extras TEXT NOT NULL DEFAULT '{}' CHECK (
    json_valid(extras) AND json_type(extras) = 'object'
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX membership_body ON membership (body_id, end_date);

CREATE INDEX membership_person ON membership (person_id);

-- Seed: the current Board of County Commissioners, from
-- https://www.clackamas.us/bcc on 2026-12-12. Start dates weren't read.
INSERT INTO person (id, name, sort_name, url) VALUES
  (
    'person_01m9nxjx1re7grhsn2rqs12h3f',
    'Craig Roberts',
    'Roberts, Craig',
    'https://www.clackamas.us/bcc/roberts'
  ),
  (
    'person_01m9nxjx1xfgk98hvn45qnqx4n',
    'Diana Helm',
    'Helm, Diana',
    'https://www.clackamas.us/bcc/helm'
  ),
  (
    'person_01m9nxjx1xft7sqg3rh9m5s9a3',
    'Paul Savas',
    'Savas, Paul',
    'https://www.clackamas.us/bcc/savas'
  ),
  (
    'person_01m9nxjx1xexa85g8z3zn150pa',
    'Martha Schrader',
    'Schrader, Martha',
    'https://www.clackamas.us/bcc/schrader'
  ),
  (
    'person_01m9nxjx1xe78vg4k9gv3pc0ya',
    'Ben West',
    'West, Ben',
    'https://www.clackamas.us/bcc/west'
  );

INSERT INTO membership (id, person_id, body_id, role) VALUES
  (
    'membership_01m9nxjx21enrbdqjrfk7h1eeg',
    'person_01m9nxjx1re7grhsn2rqs12h3f',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'Chair'
  ),
  (
    'membership_01m9nxjx21f3msy4esapz86wf6',
    'person_01m9nxjx1xfgk98hvn45qnqx4n',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'Commissioner'
  ),
  (
    'membership_01m9nxjx21fznt6ws9w67j9hxg',
    'person_01m9nxjx1xft7sqg3rh9m5s9a3',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'Commissioner'
  ),
  (
    'membership_01m9nxjx21f61t2mw1mbsc05db',
    'person_01m9nxjx1xexa85g8z3zn150pa',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'Commissioner'
  ),
  (
    'membership_01m9nxjx21enkaaakbbjsvvj5a',
    'person_01m9nxjx1xe78vg4k9gv3pc0ya',
    'body_01m9nvzyrnf25txmsjrdjbrec4',
    'Commissioner'
  );
