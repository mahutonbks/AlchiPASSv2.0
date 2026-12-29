import type { Db } from '../../core/db.ts'

export type RoleCompte = 'ADMIN' | 'RH'
export type Fonction = 'OPERATEUR' | 'COLLECTEUR'

export type Acces = {
  id: number
  role: RoleCompte | 'SALARIE'
  secret_hash: string
  echecs: number
  bloque_jusqua: number
  actif: number
}
export type AccesSalarie = Acces & { fonction: Fonction }
export type Compte = { id: number; identifiant: string; role: RoleCompte; actif: number }
export type Session =
  | { acces_id: number; role: RoleCompte; borne_id: number | null }
  | {
      acces_id: number
      role: 'SALARIE'
      salarie_id: number
      fonction: Fonction
      site_id: number
      borne_id: number | null
    }
export type Borne = { id: number; nom: string; site_id: number; active: number }

export function creerAuthRepository(db: Db) {
  const accesParId = db.prepare<[number], Acces>('SELECT * FROM acces WHERE id = ?')
  const accesParIdentifiant = db.prepare<[string], Acces>('SELECT * FROM acces WHERE identifiant = ?')
  const accesParSalarie = db.prepare<[number], AccesSalarie>(`
    SELECT a.*, s.fonction, a.actif AND s.actif AS actif
    FROM acces a JOIN salaries s ON s.id = a.salarie_id
    WHERE a.salarie_id = ?`)
  const comptes = db.prepare<[], Compte>(
    "SELECT id, identifiant, role, actif FROM acces WHERE role <> 'SALARIE' ORDER BY identifiant",
  )
  const majTentatives = db.prepare('UPDATE acces SET echecs = ?, bloque_jusqua = ? WHERE id = ?')
  const insererCompte = db.prepare('INSERT INTO acces (role, identifiant, secret_hash) VALUES (?, ?, ?)')
  const majSecret = db.prepare(
    'UPDATE acces SET secret_hash = ?, echecs = 0, bloque_jusqua = 0, actif = 1 WHERE id = ?',
  )
  const definirPin = db.prepare<[number, string], { id: number }>(`
    INSERT INTO acces (role, salarie_id, secret_hash) VALUES ('SALARIE', ?, ?)
    ON CONFLICT (salarie_id) DO UPDATE
      SET secret_hash = excluded.secret_hash, echecs = 0, bloque_jusqua = 0, actif = 1
    RETURNING id`)
  const desactiverCompte = db.prepare("UPDATE acces SET actif = 0 WHERE id = ? AND role <> 'SALARIE'")

  const purgerSessions = db.prepare('DELETE FROM sessions WHERE expire_le <= ?')
  const insererSession = db.prepare(
    'INSERT INTO sessions (jeton_hash, acces_id, borne_id, expire_le) VALUES (?, ?, ?, ?)',
  )
  const sessionValide = db.prepare<[string, number], Session>(`
    SELECT se.acces_id, a.role, a.salarie_id, s.fonction,
      COALESCE(b.site_id, s.site_id) AS site_id, se.borne_id
    FROM sessions se
    JOIN acces a ON a.id = se.acces_id
    LEFT JOIN salaries s ON s.id = a.salarie_id
    LEFT JOIN bornes b ON b.id = se.borne_id
    WHERE se.jeton_hash = ? AND se.expire_le > ?
      AND a.actif = 1 AND COALESCE(s.actif, 1) = 1 AND COALESCE(b.active, 1) = 1`)
  const supprimerSession = db.prepare('DELETE FROM sessions WHERE jeton_hash = ?')
  const supprimerSessions = db.prepare('DELETE FROM sessions WHERE acces_id = ?')

  const listerBornes = db.prepare<[], Borne>('SELECT id, nom, site_id, active FROM bornes ORDER BY nom')
  const borneParJeton = db.prepare<[string], Borne>(
    'SELECT id, nom, site_id, active FROM bornes WHERE jeton_hash = ? AND active = 1',
  )
  const insererBorne = db.prepare('INSERT INTO bornes (nom, site_id, jeton_hash) VALUES (?, ?, ?)')
  const revoquerBorne = db.prepare('UPDATE bornes SET active = 0 WHERE id = ?')

  return {
    accesParId: (id: number) => accesParId.get(id),
    accesParIdentifiant: (identifiant: string) => accesParIdentifiant.get(identifiant),
    accesParSalarie: (salarieId: number) => accesParSalarie.get(salarieId),
    comptes: () => comptes.all(),
    majTentatives: (id: number, echecs: number, bloqueJusqua: number) => {
      majTentatives.run(echecs, bloqueJusqua, id)
    },
    insererCompte: (role: RoleCompte, identifiant: string, hash: string) =>
      Number(insererCompte.run(role, identifiant, hash).lastInsertRowid),
    /** Change le secret et ferme toutes les sessions de l'accès. */
    majSecret: db.transaction((id: number, hash: string) => {
      majSecret.run(hash, id)
      supprimerSessions.run(id)
    }),
    definirPin: db.transaction((salarieId: number, hash: string) => {
      const acces = definirPin.get(salarieId, hash)
      if (acces) supprimerSessions.run(acces.id)
    }),
    desactiverCompte: (id: number) => desactiverCompte.run(id).changes > 0,

    creerSession: db.transaction(
      (jetonHash: string, accesId: number, borneId: number | null, maintenant: number, expireLe: number) => {
        purgerSessions.run(maintenant)
        insererSession.run(jetonHash, accesId, borneId, expireLe)
      },
    ),
    sessionValide: (jetonHash: string, maintenant: number) => sessionValide.get(jetonHash, maintenant),
    supprimerSession: (jetonHash: string) => { supprimerSession.run(jetonHash) },

    listerBornes: () => listerBornes.all(),
    borneParJeton: (jetonHash: string) => borneParJeton.get(jetonHash),
    insererBorne: (nom: string, siteId: number, jetonHash: string) =>
      Number(insererBorne.run(nom, siteId, jetonHash).lastInsertRowid),
    revoquerBorne: (id: number) => revoquerBorne.run(id).changes > 0,
  }
}
