import { traduireContrainte, type Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import type { Periode } from '../../core/periode.ts'
import type { PointagesService } from '../pointages/service.ts'
import { creerAvisRepository } from './repository.ts'

export type AvisService = ReturnType<typeof creerAvisService>

export function creerAvisService(
  db: Db, pointages: Pick<PointagesService, 'jourTermine'>, horloge: () => number = Date.now,
) {
  const repo = creerAvisRepository(db)

  return {
    lister: ({ du, au }: Periode) =>
      repo.lister(du, au).map((a) => ({ ...a, creeLe: new Date(a.creeLe).toISOString() })),
    existe: repo.existe,

    /** L'avis porte sur le dernier poste terminé. */
    donner(salarieId: number, note: number, commentaire: string): { id: number; jour: string } {
      const jour = pointages.jourTermine(salarieId)
      if (!jour) throw new ErreurHttp(409, 'L’avis se donne après le départ')
      try {
        return { id: repo.inserer(salarieId, jour, note, commentaire, horloge()), jour }
      } catch (err) {
        return traduireContrainte(err, 'Avis déjà donné pour cette journée', 'Salarié introuvable')
      }
    },
  }
}
