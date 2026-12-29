import type { Db } from '../../core/db.ts'

export type Creneau =
  | { nature: 'TRAVAIL'; debut: string; fin: string }
  | { nature: 'CONGE' | 'ABSENCE' }
export type JourPlanning = {
  salarieId: number
  jour: string
  nature: Creneau['nature']
  debut: string | null
  fin: string | null
}
export type DonneesPause = { libelle: string; debut: string; fin: string }
export type Pause = DonneesPause & { id: number }

export function creerPlanningRepository(db: Db) {
  const colonnes = 'salarie_id AS salarieId, jour, nature, debut, fin'
  const tous = db.prepare<[string, string], JourPlanning>(
    `SELECT ${colonnes} FROM planning WHERE jour BETWEEN ? AND ? ORDER BY salarie_id, jour`,
  )
  const duSalarie = db.prepare<[number, string, string], JourPlanning>(
    `SELECT ${colonnes} FROM planning WHERE salarie_id = ? AND jour BETWEEN ? AND ? ORDER BY jour`,
  )
  const vider = db.prepare('DELETE FROM planning WHERE salarie_id = ? AND jour BETWEEN ? AND ?')
  const inserer = db.prepare<[JourPlanning]>(`
    INSERT INTO planning (salarie_id, jour, nature, debut, fin)
    VALUES (@salarieId, @jour, @nature, @debut, @fin)`)
  const copier = db.prepare(`
    INSERT INTO planning (salarie_id, jour, nature, debut, fin)
    SELECT p.salarie_id, date(p.jour, ?), p.nature, p.debut, p.fin
    FROM planning p JOIN salaries s ON s.id = p.salarie_id
    WHERE p.jour BETWEEN ? AND ? AND p.nature = 'TRAVAIL' AND s.actif = 1
    ON CONFLICT DO NOTHING`)
  const pauses = db.prepare<[], Pause>('SELECT id, libelle, debut, fin FROM pauses_collectives ORDER BY debut, id')
  const insererPause = db.prepare<[DonneesPause]>(
    'INSERT INTO pauses_collectives (libelle, debut, fin) VALUES (@libelle, @debut, @fin)',
  )
  const modifierPause = db.prepare<[Pause]>(
    'UPDATE pauses_collectives SET libelle = @libelle, debut = @debut, fin = @fin WHERE id = @id',
  )
  const supprimerPause = db.prepare('DELETE FROM pauses_collectives WHERE id = ?')

  return {
    tous: (du: string, au: string) => tous.all(du, au),
    duSalarie: (salarieId: number, du: string, au: string) => duSalarie.all(salarieId, du, au),
    remplacer: db.transaction((salarieId: number, du: string, au: string, jours: JourPlanning[]) => {
      vider.run(salarieId, du, au)
      for (const jour of jours) inserer.run(jour)
    }),
    copier: (decalageJours: number, du: string, au: string) => copier.run(`${decalageJours} days`, du, au).changes,
    pauses: () => pauses.all(),
    insererPause: (p: DonneesPause) => Number(insererPause.run(p).lastInsertRowid),
    modifierPause: (p: Pause) => modifierPause.run(p).changes > 0,
    supprimerPause: (id: number) => supprimerPause.run(id).changes > 0,
  }
}
