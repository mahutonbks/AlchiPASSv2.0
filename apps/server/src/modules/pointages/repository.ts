import type { Db } from '../../core/db.ts'
import type { Epi, PointageEffectif, TypePointage } from './postes.ts'

export type NouveauPointage = {
  salarieId: number
  siteId: number
  borneId: number | null
  type: TypePointage
  horodatage: number
  epi: Epi | null
  envoi: { cle: string; recuLe: number } | null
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

type LigneEpi = { gilet: number | null; bottes: number | null; casque: number | null }
type LigneEffective = Omit<PointageEffectif, 'epi' | 'horsLigne'> & LigneEpi & { recuLe: number | null }
type LigneManquant = {
  pointageId: number
  salarieId: number
  siteId: number
  borneId: number | null
  type: TypePointage
  horodatage: number
  annule: number
} & LigneEpi

/** En deçà, le délai d'envoi est celui d'un réseau normal. */
export const DELAI_HORS_LIGNE = 60_000

function lireEpi({ gilet, bottes, casque }: LigneEpi): Epi | null {
  return gilet === null ? null : { gilet: gilet === 1, bottes: bottes === 1, casque: casque === 1 }
}

export function creerPointagesRepository(db: Db) {
  const effectifs = db.prepare<[number, number, number], LigneEffective>(`
    SELECT source, id, type, horodatage, gilet, bottes, casque, recu_le AS recuLe
    FROM pointages_effectifs
    LEFT JOIN controles_epi e ON source = 'POINTAGE' AND e.pointage_id = id
    LEFT JOIN envois v ON source = 'POINTAGE' AND v.pointage_id = id
    WHERE salarie_id = ? AND horodatage >= ? AND horodatage < ?
    ORDER BY horodatage, source DESC, id`)
  const existe = db.prepare<[string, number, number]>(`
    SELECT 1 FROM pointages_effectifs
    WHERE source = ? AND id = ? AND salarie_id = ?`)
  const inserer = db.prepare<[Omit<NouveauPointage, 'epi' | 'envoi'>]>(`
    INSERT INTO pointages (salarie_id, site_id, borne_id, type, horodatage)
    VALUES (@salarieId, @siteId, @borneId, @type, @horodatage)`)
  const insererEpi = db.prepare(
    'INSERT INTO controles_epi (pointage_id, gilet, bottes, casque) VALUES (?, ?, ?, ?)',
  )
  const insererEnvoi = db.prepare('INSERT INTO envois (pointage_id, cle, recu_le) VALUES (?, ?, ?)')
  const parCle = db.prepare<[string], { id: number; salarieId: number; type: TypePointage; horodatage: number }>(`
    SELECT p.id, p.salarie_id AS salarieId, p.type, p.horodatage
    FROM envois v JOIN pointages p ON p.id = v.pointage_id WHERE v.cle = ?`)
  const epiManquants = db.prepare<[number, number], LigneManquant>(`
    SELECT p.id AS pointageId, p.salarie_id AS salarieId, p.site_id AS siteId, p.borne_id AS borneId,
      p.type, p.horodatage, e.gilet, e.bottes, e.casque,
      EXISTS (SELECT 1 FROM corrections c WHERE c.annule_pointage_id = p.id) AS annule
    FROM pointages p JOIN controles_epi e ON e.pointage_id = p.id
    WHERE p.horodatage >= ? AND p.horodatage < ? AND e.gilet + e.bottes + e.casque < 3
    ORDER BY p.horodatage, p.id`)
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
    effectifs: (salarieId: number, debut: number, fin: number): PointageEffectif[] =>
      effectifs.all(salarieId, debut, fin).map(({ gilet, bottes, casque, recuLe, ...p }) => ({
        ...p,
        epi: lireEpi({ gilet, bottes, casque }),
        horsLigne: recuLe !== null && recuLe - p.horodatage >= DELAI_HORS_LIGNE,
      })),
    existe: (source: PointageEffectif['source'], id: number, salarieId: number) =>
      existe.get(source, id, salarieId) !== undefined,
    inserer: db.transaction(({ epi, envoi, ...pointage }: NouveauPointage): number => {
      const id = Number(inserer.run(pointage).lastInsertRowid)
      if (epi) insererEpi.run(id, Number(epi.gilet), Number(epi.bottes), Number(epi.casque))
      if (envoi) insererEnvoi.run(id, envoi.cle, envoi.recuLe)
      return id
    }),
    parCle: (cle: string) => parCle.get(cle),
    epiManquants: (debut: number, fin: number) =>
      epiManquants.all(debut, fin).map(({ gilet, bottes, casque, annule, ...p }) => ({
        ...p, epi: lireEpi({ gilet, bottes, casque }), annule: annule === 1,
      })),
    insererCorrection: (c: NouvelleCorrection) => Number(insererCorrection.run(c).lastInsertRowid),
    corrections: (salarieId: number, debut: number, fin: number) => corrections.all(salarieId, debut, fin),
  }
}
