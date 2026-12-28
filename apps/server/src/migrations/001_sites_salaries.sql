CREATE TABLE sites (
  id  INTEGER PRIMARY KEY,
  nom TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE salaries (
  id           INTEGER PRIMARY KEY,
  nom          TEXT NOT NULL,
  prenom       TEXT NOT NULL,
  fonction     TEXT NOT NULL CHECK (fonction IN ('OPERATEUR', 'COLLECTEUR')),
  site_id      INTEGER NOT NULL REFERENCES sites(id),
  heures_hebdo INTEGER NOT NULL DEFAULT 35 CHECK (heures_hebdo BETWEEN 1 AND 48),
  actif        INTEGER NOT NULL DEFAULT 1 CHECK (actif IN (0, 1))
) STRICT;

CREATE INDEX idx_salaries_site ON salaries(site_id);
