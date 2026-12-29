CREATE TABLE casques (
  id     INTEGER PRIMARY KEY,
  numero TEXT NOT NULL UNIQUE COLLATE NOCASE,
  uid    TEXT NOT NULL UNIQUE,
  etat   TEXT NOT NULL DEFAULT 'ACTIF' CHECK (etat IN ('ACTIF', 'DEFECTUEUX', 'INACTIF'))
) STRICT;

-- Un casque par salarié et un salarié par casque, chaque jour.
CREATE TABLE attributions (
  id         INTEGER PRIMARY KEY,
  jour       TEXT NOT NULL,
  casque_id  INTEGER NOT NULL REFERENCES casques(id),
  salarie_id INTEGER NOT NULL REFERENCES salaries(id),
  UNIQUE (jour, casque_id),
  UNIQUE (jour, salarie_id)
) STRICT;
