import type { Db } from '../../core/db.ts'
import type { TypePointage } from '../pointages/postes.ts'

export type NouveauSecours = {
  cle: string
  borneId: number
  uid: string
  salarieId: number | null
  type: TypePointage
  horodatage: number
  recuLe: number
  pointageId: number | null
  refus: string | null
}
export type Secours = Omit<NouveauSecours, 'cle' | 'borneId'> & { id: number; borne: string }

export function creerSecoursRepository(db: Db) {
  const parCle = db.prepare<[string], { id: number }>('SELECT id FROM pointages_secours WHERE cle = ?')
  const inserer = db.prepare<[NouveauSecours]>(`
    INSERT INTO pointages_secours
      (cle, borne_id, uid, salarie_id, type, horodatage, recu_le, pointage_id, refus)
    VALUES (@cle, @borneId, @uid, @salarieId, @type, @horodatage, @recuLe, @pointageId, @refus)`)
  const aVerifier = db.prepare<[], Secours>(`
    SELECT s.id, b.nom AS borne, s.uid, s.salarie_id AS salarieId, s.type, s.horodatage,
      s.recu_le AS recuLe, s.pointage_id AS pointageId, s.refus
    FROM pointages_secours s JOIN bornes b ON b.id = s.borne_id
    WHERE s.verifie_le IS NULL ORDER BY s.horodatage, s.id`)
  const verifier = db.prepare(
    'UPDATE pointages_secours SET verifie_par = ?, verifie_le = ? WHERE id = ? AND verifie_le IS NULL',
  )

  return {
    parCle: (cle: string) => parCle.get(cle),
    inserer: (s: NouveauSecours) => Number(inserer.run(s).lastInsertRowid),
    aVerifier: () => aVerifier.all(),
    verifier: (id: number, parAccesId: number, le: number) => verifier.run(parAccesId, le, id).changes > 0,
  }
}
