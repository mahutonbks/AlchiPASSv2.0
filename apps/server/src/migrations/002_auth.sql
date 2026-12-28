CREATE TABLE bornes (
  id         INTEGER PRIMARY KEY,
  nom        TEXT NOT NULL UNIQUE,
  site_id    INTEGER NOT NULL REFERENCES sites(id),
  jeton_hash TEXT NOT NULL UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

-- Un accès est soit un compte de gestion (identifiant + mot de passe),
-- soit celui d'un salarié (salarie_id + PIN).
CREATE TABLE acces (
  id            INTEGER PRIMARY KEY,
  role          TEXT NOT NULL CHECK (role IN ('ADMIN', 'RH', 'SALARIE')),
  identifiant   TEXT UNIQUE COLLATE NOCASE,
  salarie_id    INTEGER UNIQUE REFERENCES salaries(id),
  secret_hash   TEXT NOT NULL,
  echecs        INTEGER NOT NULL DEFAULT 0,
  bloque_jusqua INTEGER NOT NULL DEFAULT 0,
  actif         INTEGER NOT NULL DEFAULT 1 CHECK (actif IN (0, 1)),
  CHECK ((role = 'SALARIE') = (salarie_id IS NOT NULL)),
  CHECK ((role = 'SALARIE') = (identifiant IS NULL))
) STRICT;

-- Dates en millisecondes Unix. Seule l'empreinte des jetons est conservée.
CREATE TABLE sessions (
  jeton_hash TEXT PRIMARY KEY,
  acces_id   INTEGER NOT NULL REFERENCES acces(id),
  borne_id   INTEGER REFERENCES bornes(id),
  expire_le  INTEGER NOT NULL
) STRICT;

CREATE INDEX idx_sessions_acces ON sessions(acces_id);
