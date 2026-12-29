import type { Db } from '../../core/db.ts'

export type Avis = {
  id: number
  salarieId: number
  jour: string
  note: number
  commentaire: string
  creeLe: number
}

export function creerAvisRepository(db: Db) {
  const lister = db.prepare<[string, string], Avis>(`
    SELECT id, salarie_id AS salarieId, jour, note, commentaire, cree_le AS creeLe
    FROM avis WHERE jour BETWEEN ? AND ? ORDER BY jour DESC, id DESC`)
  const existe = db.prepare<[number, string]>('SELECT 1 FROM avis WHERE salarie_id = ? AND jour = ?')
  const inserer = db.prepare(
    'INSERT INTO avis (salarie_id, jour, note, commentaire, cree_le) VALUES (?, ?, ?, ?, ?)',
  )

  return {
    lister: (du: string, au: string) => lister.all(du, au),
    existe: (salarieId: number, jour: string) => existe.get(salarieId, jour) !== undefined,
    inserer: (salarieId: number, jour: string, note: number, commentaire: string, creeLe: number) =>
      Number(inserer.run(salarieId, jour, note, commentaire, creeLe).lastInsertRowid),
  }
}
