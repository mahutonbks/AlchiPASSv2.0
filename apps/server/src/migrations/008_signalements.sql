-- Demande de remplacement d'équipements. Dates en millisecondes Unix.
CREATE TABLE signalements (
  id         INTEGER PRIMARY KEY,
  salarie_id INTEGER NOT NULL REFERENCES salaries(id),
  gilet      INTEGER NOT NULL CHECK (gilet IN (0, 1)),
  bottes     INTEGER NOT NULL CHECK (bottes IN (0, 1)),
  casque     INTEGER NOT NULL CHECK (casque IN (0, 1)),
  details    TEXT NOT NULL,
  auteur_id  INTEGER NOT NULL REFERENCES acces(id),
  cree_le    INTEGER NOT NULL,
  traite_par INTEGER REFERENCES acces(id),
  traite_le  INTEGER,
  CHECK (gilet + bottes + casque > 0),
  CHECK ((traite_par IS NULL) = (traite_le IS NULL))
) STRICT;

CREATE INDEX idx_signalements_salarie ON signalements(salarie_id);
