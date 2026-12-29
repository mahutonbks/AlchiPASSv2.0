-- Un avis par salarié et par poste terminé (jour de l'arrivée).
CREATE TABLE avis (
  id          INTEGER PRIMARY KEY,
  salarie_id  INTEGER NOT NULL REFERENCES salaries(id),
  jour        TEXT NOT NULL,
  note        INTEGER NOT NULL CHECK (note BETWEEN 1 AND 5),
  commentaire TEXT NOT NULL,
  cree_le     INTEGER NOT NULL,
  UNIQUE (salarie_id, jour)
) STRICT;

CREATE INDEX idx_avis_jour ON avis(jour);

-- cle évite d'envoyer deux fois la même notification.
CREATE TABLE notifications (
  id         INTEGER PRIMARY KEY,
  salarie_id INTEGER NOT NULL REFERENCES salaries(id),
  type       TEXT NOT NULL CHECK (type IN
    ('RAPPEL_ARRIVEE', 'RAPPEL_PAUSE', 'RAPPEL_FIN_PAUSE', 'RAPPEL_DEPART', 'DEMANDE_AVIS')),
  cle        TEXT NOT NULL,
  cree_le    INTEGER NOT NULL,
  expire_le  INTEGER NOT NULL,
  lue_le     INTEGER,
  UNIQUE (salarie_id, type, cle)
) STRICT;
