-- Dates en millisecondes Unix. borne_id absent : pointage à distance.
CREATE TABLE pointages (
  id         INTEGER PRIMARY KEY,
  salarie_id INTEGER NOT NULL REFERENCES salaries(id),
  site_id    INTEGER NOT NULL REFERENCES sites(id),
  borne_id   INTEGER REFERENCES bornes(id),
  type       TEXT NOT NULL CHECK (type IN ('ARRIVEE', 'DEBUT_PAUSE', 'FIN_PAUSE', 'DEPART')),
  horodatage INTEGER NOT NULL,
  CHECK (borne_id IS NOT NULL OR type IN ('DEBUT_PAUSE', 'FIN_PAUSE'))
) STRICT;

CREATE INDEX idx_pointages_salarie ON pointages(salarie_id, horodatage);

-- Une correction annule une ligne, en ajoute une, ou fait les deux (modification).
CREATE TABLE corrections (
  id                   INTEGER PRIMARY KEY,
  salarie_id           INTEGER NOT NULL REFERENCES salaries(id),
  annule_pointage_id   INTEGER UNIQUE REFERENCES pointages(id),
  annule_correction_id INTEGER UNIQUE REFERENCES corrections(id),
  type                 TEXT CHECK (type IN ('ARRIVEE', 'DEBUT_PAUSE', 'FIN_PAUSE', 'DEPART')),
  horodatage           INTEGER,
  motif                TEXT NOT NULL,
  auteur_id            INTEGER NOT NULL REFERENCES acces(id),
  cree_le              INTEGER NOT NULL,
  CHECK ((type IS NULL) = (horodatage IS NULL)),
  CHECK (annule_pointage_id IS NULL OR annule_correction_id IS NULL),
  CHECK (COALESCE(type, annule_pointage_id, annule_correction_id) IS NOT NULL)
) STRICT;

CREATE INDEX idx_corrections_salarie ON corrections(salarie_id, horodatage);

CREATE TRIGGER pointages_sans_modification BEFORE UPDATE ON pointages
BEGIN SELECT RAISE(ABORT, 'Un pointage est immuable'); END;
CREATE TRIGGER pointages_sans_suppression BEFORE DELETE ON pointages
BEGIN SELECT RAISE(ABORT, 'Un pointage est immuable'); END;
CREATE TRIGGER corrections_sans_modification BEFORE UPDATE ON corrections
BEGIN SELECT RAISE(ABORT, 'Une correction est immuable'); END;
CREATE TRIGGER corrections_sans_suppression BEFORE DELETE ON corrections
BEGIN SELECT RAISE(ABORT, 'Une correction est immuable'); END;

-- Ce qui compte réellement, une fois les corrections appliquées.
CREATE VIEW pointages_effectifs AS
SELECT 'POINTAGE' AS source, p.id, p.salarie_id, p.type, p.horodatage
FROM pointages p
WHERE NOT EXISTS (SELECT 1 FROM corrections c WHERE c.annule_pointage_id = p.id)
UNION ALL
SELECT 'CORRECTION', c.id, c.salarie_id, c.type, c.horodatage
FROM corrections c
WHERE c.type IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM corrections a WHERE a.annule_correction_id = c.id);
