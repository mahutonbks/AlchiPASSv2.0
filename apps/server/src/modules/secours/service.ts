import type { Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import type { CasquesService } from '../casques/service.ts'
import type { DemandePointage, Envoi, PointagesService } from '../pointages/service.ts'
import { creerSecoursRepository } from './repository.ts'

type Dependances = {
  casques: Pick<CasquesService, 'porteur'>
  pointages: Pick<PointagesService, 'pointer'>
}

export type SecoursService = ReturnType<typeof creerSecoursService>

export function creerSecoursService(
  db: Db, { casques, pointages }: Dependances, horloge: () => number = Date.now,
) {
  const repo = creerSecoursRepository(db)

  return {
    /** N'échoue pas si le pointage est impossible : la borne ne pourrait rien en faire, les RH si. */
    recevoir: db.transaction((
      borne: { borneId: number; siteId: number }, uid: string, demande: DemandePointage, envoi: Envoi,
    ): { id: number } => {
      const deja = repo.parCle(envoi.cle)
      if (deja) return deja

      const recuLe = horloge()
      const horodatage = recuLe - envoi.ilYaMs
      const porteur = casques.porteur(uid, horodatage)
      let pointageId: number | null = null
      let refus: string | null = 'Puce inconnue ou casque non attribué ce jour-là'
      if (porteur) {
        try {
          pointageId = pointages.pointer({ ...borne, salarieId: porteur.salarieId }, demande, envoi).id
          refus = null
        } catch (err) {
          if (!(err instanceof ErreurHttp)) throw err
          refus = err.message
        }
      }
      return {
        id: repo.inserer({
          cle: envoi.cle, borneId: borne.borneId, uid, salarieId: porteur?.salarieId ?? null,
          type: demande.type, horodatage, recuLe, pointageId, refus,
        }),
      }
    }),

    aVerifier: () => repo.aVerifier().map((s) => ({
      ...s, horodatage: new Date(s.horodatage).toISOString(), recuLe: new Date(s.recuLe).toISOString(),
    })),

    verifier(id: number, parAccesId: number): void {
      if (!repo.verifier(id, parAccesId, horloge())) throw new ErreurHttp(404, 'Pointage introuvable ou déjà vérifié')
    },
  }
}
