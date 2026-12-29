import type { Db } from '../../core/db.ts'

export type Equipements = { gilet: boolean; bottes: boolean; casque: boolean }
export type NouveauSignalement = {
  salarieId: number
  equipements: Equipements
  details: string
  auteurId: number
  creeLe: number
}
export type Signalement = NouveauSignalement & { id: number; traitePar: number | null; traiteLe: number | null }
type Ligne = Omit<Signalement, 'equipements'> & { gilet: number; bottes: number; casque: number }

export function creerSignalementsRepository(db: Db) {
  const colonnes = `id, salarie_id AS salarieId, gilet, bottes, casque, details, auteur_id AS auteurId,
    cree_le AS creeLe, traite_par AS traitePar, traite_le AS traiteLe`
  const parEtat = db.prepare<[number], Ligne>(
    `SELECT ${colonnes} FROM signalements WHERE (traite_le IS NOT NULL) = ? ORDER BY id DESC`,
  )
  const duSalarie = db.prepare<[number], Ligne>(
    `SELECT ${colonnes} FROM signalements WHERE salarie_id = ? ORDER BY id DESC`,
  )
  const existe = db.prepare<[number]>('SELECT 1 FROM signalements WHERE id = ?')
  const inserer = db.prepare(`
    INSERT INTO signalements (salarie_id, gilet, bottes, casque, details, auteur_id, cree_le)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
  const traiter = db.prepare(
    'UPDATE signalements SET traite_par = ?, traite_le = ? WHERE id = ? AND traite_le IS NULL',
  )

  const lire = ({ gilet, bottes, casque, ...s }: Ligne): Signalement => ({
    ...s, equipements: { gilet: gilet === 1, bottes: bottes === 1, casque: casque === 1 },
  })

  return {
    parEtat: (traite: boolean) => parEtat.all(Number(traite)).map(lire),
    duSalarie: (salarieId: number) => duSalarie.all(salarieId).map(lire),
    existe: (id: number) => existe.get(id) !== undefined,
    inserer: ({ salarieId, equipements: e, details, auteurId, creeLe }: NouveauSignalement) => Number(inserer.run(
      salarieId, Number(e.gilet), Number(e.bottes), Number(e.casque), details, auteurId, creeLe,
    ).lastInsertRowid),
    traiter: (id: number, parAccesId: number, le: number) => traiter.run(parAccesId, le, id).changes > 0,
  }
}
