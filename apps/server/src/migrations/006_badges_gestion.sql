-- Badge d'un compte ADMIN ou RH. Il désigne le compte, le mot de passe reste exigé.
CREATE TABLE badges_gestion (
  id       INTEGER PRIMARY KEY,
  uid      TEXT NOT NULL UNIQUE,
  acces_id INTEGER NOT NULL REFERENCES acces(id)
) STRICT;
