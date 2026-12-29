-- Déclaré à chaque arrivée et retour de pause. Un équipement manquant est enregistré, pas bloquant.
CREATE TABLE controles_epi (
  pointage_id INTEGER PRIMARY KEY REFERENCES pointages(id),
  gilet       INTEGER NOT NULL CHECK (gilet IN (0, 1)),
  bottes      INTEGER NOT NULL CHECK (bottes IN (0, 1)),
  casque      INTEGER NOT NULL CHECK (casque IN (0, 1))
) STRICT;

CREATE TRIGGER controles_epi_sans_modification BEFORE UPDATE ON controles_epi
BEGIN SELECT RAISE(ABORT, 'Un contrôle EPI est immuable'); END;
CREATE TRIGGER controles_epi_sans_suppression BEFORE DELETE ON controles_epi
BEGIN SELECT RAISE(ABORT, 'Un contrôle EPI est immuable'); END;

CREATE INDEX idx_pointages_horodatage ON pointages(horodatage);
