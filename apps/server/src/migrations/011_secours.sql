-- Pointages faits à la borne pendant une panne de réseau : casque seul, sans PIN.
-- Chaque ligne attend la vérification des RH, que le pointage ait pu être créé ou non.
CREATE TABLE pointages_secours (
  id          INTEGER PRIMARY KEY,
  cle         TEXT NOT NULL UNIQUE,
  borne_id    INTEGER NOT NULL REFERENCES bornes(id),
  uid         TEXT NOT NULL,
  salarie_id  INTEGER REFERENCES salaries(id),
  type        TEXT NOT NULL CHECK (type IN ('ARRIVEE', 'DEBUT_PAUSE', 'FIN_PAUSE', 'DEPART')),
  horodatage  INTEGER NOT NULL,
  recu_le     INTEGER NOT NULL,
  pointage_id INTEGER UNIQUE REFERENCES pointages(id),
  refus       TEXT,
  verifie_par INTEGER REFERENCES acces(id),
  verifie_le  INTEGER,
  CHECK ((pointage_id IS NULL) = (refus IS NOT NULL)),
  CHECK ((verifie_par IS NULL) = (verifie_le IS NULL))
) STRICT;

CREATE TRIGGER pointages_secours_sans_suppression BEFORE DELETE ON pointages_secours
BEGIN SELECT RAISE(ABORT, 'Un pointage de secours est immuable'); END;
