import type { Db } from '../../core/db.ts'

export type DonneesCasque = { numero: string; uid: string; etat: 'ACTIF' | 'DEFECTUEUX' | 'INACTIF' }
export type Casque = DonneesCasque & { id: number }
export type Attribution = { id: number; jour: string; casqueId: number; salarieId: number }
export type Badge = { id: number; uid: string; accesId: number }
export type Porteur = { salarieId: number; nom: string; prenom: string }

export function creerCasquesRepository(db: Db) {
  const casques = db.prepare<[], Casque>('SELECT id, numero, uid, etat FROM casques ORDER BY numero')
  const casque = db.prepare<[number], Casque>('SELECT id, numero, uid, etat FROM casques WHERE id = ?')
  const inserer = db.prepare<[DonneesCasque]>('INSERT INTO casques (numero, uid, etat) VALUES (@numero, @uid, @etat)')
  const modifier = db.prepare<[Casque]>('UPDATE casques SET numero = @numero, uid = @uid, etat = @etat WHERE id = @id')
  const attributions = db.prepare<[string], Attribution>(`
    SELECT id, jour, casque_id AS casqueId, salarie_id AS salarieId
    FROM attributions WHERE jour = ? ORDER BY id`)
  const libererSalarie = db.prepare('DELETE FROM attributions WHERE jour = ? AND salarie_id = ?')
  const attribuer = db.prepare('INSERT INTO attributions (jour, casque_id, salarie_id) VALUES (?, ?, ?)')
  const retirer = db.prepare('DELETE FROM attributions WHERE id = ?')
  const porteur = db.prepare<[string, string], Porteur>(`
    SELECT s.id AS salarieId, s.nom, s.prenom
    FROM casques c
    JOIN attributions a ON a.casque_id = c.id
    JOIN salaries s ON s.id = a.salarie_id
    WHERE c.uid = ? AND a.jour = ? AND c.etat = 'ACTIF' AND s.actif = 1`)
  const attribue = db.prepare<[string, string]>(`
    SELECT 1 FROM attributions a JOIN casques c ON c.id = a.casque_id WHERE c.uid = ? AND a.jour = ?`)

  const badges = db.prepare<[], Badge>('SELECT id, uid, acces_id AS accesId FROM badges_gestion ORDER BY id')
  const badge = db.prepare<[string], Badge>('SELECT id, uid, acces_id AS accesId FROM badges_gestion WHERE uid = ?')
  const insererBadge = db.prepare('INSERT INTO badges_gestion (uid, acces_id) VALUES (?, ?)')
  const supprimerBadge = db.prepare('DELETE FROM badges_gestion WHERE id = ?')
  const casqueParUid = db.prepare<[string]>('SELECT 1 FROM casques WHERE uid = ?')

  return {
    badges: () => badges.all(),
    badge: (uid: string) => badge.get(uid),
    insererBadge: (uid: string, accesId: number) => Number(insererBadge.run(uid, accesId).lastInsertRowid),
    supprimerBadge: (id: number) => supprimerBadge.run(id).changes > 0,
    estUnCasque: (uid: string) => casqueParUid.get(uid) !== undefined,
    casques: () => casques.all(),
    casque: (id: number) => casque.get(id),
    inserer: (c: DonneesCasque) => Number(inserer.run(c).lastInsertRowid),
    modifier: (c: Casque) => modifier.run(c).changes > 0,
    attributions: (jour: string) => attributions.all(jour),
    /** Remplace le casque que le salarié avait déjà ce jour-là. */
    attribuer: db.transaction((jour: string, casqueId: number, salarieId: number): number => {
      libererSalarie.run(jour, salarieId)
      return Number(attribuer.run(jour, casqueId, salarieId).lastInsertRowid)
    }),
    retirer: (id: number) => retirer.run(id).changes > 0,
    porteur: (uid: string, jour: string) => porteur.get(uid, jour),
    estAttribue: (uid: string, jour: string) => attribue.get(uid, jour) !== undefined,
  }
}
