import type { Db } from '../../core/db.ts'
import type { PointageEffectif, TypePointage } from './postes.ts'

export type NouveauPointage = {
  salarieId: number
  siteId: number
  borneId: number | null
  type: TypePointage
  horodatage: number
}
export type NouvelleCorrection = {
  salarieId: number
  annulePointageId: number | null
  annuleCorrectionId: number | null
  type: TypePointage | null
  horodatage: number | null
  motif: string
  auteurId: number
  creeLe: number
}
export type Correction = NouvelleCorrection & { id: number }

export function creerPointagesRepository(db: Db) {
  const effectifs = db.prepare<[number, number, number], PointageEffectif>(`
    SELECT source, id, type, horodatage FROM pointages_effectifs
    WHERE salarie_id = ? AND horodatage >= ? AND horodatage < ?
    ORDER BY horodatage, source DESC, id`)
  const effectif = db.prepare<[string, number, number], PointageEffectif>(`
    SELECT source, id, type, horodatage FROM pointages_effectifs
    WHERE source = ? AND id = ? AND salarie_id = ?`)
  const inserer = db.prepare<[NouveauPointage]>(`
    INSERT INTO pointages (salarie_id, site_id, borne_id, type, horodatage)
    VALUES (@salarieId, @siteId, @borneId, @type, @horodatage)`)
  const insererCorrection = db.prepare<[NouvelleCorrection]>(`
    INSERT INTO corrections
      (salarie_id, annule_pointage_id, annule_correction_id, type, horodatage, motif, auteur_id, cree_le)
    VALUES (@salarieId, @annulePointageId, @annuleCorrectionId, @type, @horodatage, @motif, @auteurId, @creeLe)`)
  const corrections = db.prepare<[number, number, number], Correction>(`
    SELECT id, salarie_id AS salarieId, annule_pointage_id AS annulePointageId,
      annule_correction_id AS annuleCorrectionId, type, horodatage, motif,
      auteur_id AS auteurId, cree_le AS creeLe
    FROM corrections WHERE salarie_id = ? AND cree_le >= ? AND cree_le < ? ORDER BY id`)

  return {
    effectifs: (salarieId: number, debut: number, fin: number) => effectifs.all(salarieId, debut, fin),
    effectif: (source: PointageEffectif['source'], id: number, salarieId: number) =>
      effectif.get(source, id, salarieId),
    inserer: (p: NouveauPointage) => Number(inserer.run(p).lastInsertRowid),
    insererCorrection: (c: NouvelleCorrection) => Number(insererCorrection.run(c).lastInsertRowid),
    corrections: (salarieId: number, debut: number, fin: number) => corrections.all(salarieId, debut, fin),
  }
}
