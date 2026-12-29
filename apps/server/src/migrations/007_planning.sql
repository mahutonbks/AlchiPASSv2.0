-- Un jour sans ligne n'est pas travaillé. fin < debut : le poste finit le lendemain.
CREATE TABLE planning (
  salarie_id INTEGER NOT NULL REFERENCES salaries(id),
  jour       TEXT NOT NULL,
  nature     TEXT NOT NULL CHECK (nature IN ('TRAVAIL', 'CONGE', 'ABSENCE')),
  debut      TEXT,
  fin        TEXT,
  PRIMARY KEY (salarie_id, jour),
  CHECK ((nature = 'TRAVAIL') = (debut IS NOT NULL)),
  CHECK ((debut IS NULL) = (fin IS NULL)),
  CHECK (debut <> fin)
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_planning_jour ON planning(jour);

CREATE TABLE pauses_collectives (
  id      INTEGER PRIMARY KEY,
  libelle TEXT NOT NULL,
  debut   TEXT NOT NULL,
  fin     TEXT NOT NULL,
  CHECK (debut <> fin)
) STRICT;

INSERT INTO pauses_collectives (libelle, debut, fin) VALUES
  ('Pause matin', '10:30', '10:45'),
  ('Pause déjeuner', '12:30', '13:00');
