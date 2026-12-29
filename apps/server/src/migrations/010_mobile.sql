-- Envoi d'un pointage par un appareil : cle rend l'envoi rejouable sans doublon.
-- recu_le bien après l'horodatage : pointage fait hors ligne, à l'heure déclarée par l'appareil.
CREATE TABLE envois (
  pointage_id INTEGER PRIMARY KEY REFERENCES pointages(id),
  cle         TEXT NOT NULL UNIQUE,
  recu_le     INTEGER NOT NULL
) STRICT;

CREATE TRIGGER envois_sans_modification BEFORE UPDATE ON envois
BEGIN SELECT RAISE(ABORT, 'Un envoi est immuable'); END;
CREATE TRIGGER envois_sans_suppression BEFORE DELETE ON envois
BEGIN SELECT RAISE(ABORT, 'Un envoi est immuable'); END;

ALTER TABLE notifications ADD COLUMN pousse_le INTEGER;

CREATE TABLE abonnements_push (
  id         INTEGER PRIMARY KEY,
  salarie_id INTEGER NOT NULL REFERENCES salaries(id),
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL
) STRICT;

CREATE INDEX idx_abonnements_salarie ON abonnements_push(salarie_id);

-- Clés VAPID, créées au premier usage : elles identifient ce serveur auprès des navigateurs.
CREATE TABLE cles_push (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  publique TEXT NOT NULL,
  privee   TEXT NOT NULL
) STRICT;
