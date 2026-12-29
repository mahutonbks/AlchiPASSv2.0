import { traduireContrainte, type Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import { creerSignalementsRepository, type Equipements, type Signalement } from './repository.ts'

export type SignalementsService = ReturnType<typeof creerSignalementsService>

const versClient = (s: Signalement) => ({
  ...s,
  creeLe: new Date(s.creeLe).toISOString(),
  traiteLe: s.traiteLe === null ? null : new Date(s.traiteLe).toISOString(),
})

export function creerSignalementsService(db: Db) {
  const repo = creerSignalementsRepository(db)

  return {
    parEtat: (traite: boolean) => repo.parEtat(traite).map(versClient),
    duSalarie: (salarieId: number) => repo.duSalarie(salarieId).map(versClient),

    creer(salarieId: number, equipements: Equipements, details: string, auteurId: number): number {
      try {
        return repo.inserer({ salarieId, equipements, details, auteurId, creeLe: Date.now() })
      } catch (err) {
        return traduireContrainte(err, 'Signalement déjà enregistré', 'Salarié introuvable')
      }
    },

    traiter(id: number, parAccesId: number): void {
      if (repo.traiter(id, parAccesId, Date.now())) return
      if (repo.existe(id)) throw new ErreurHttp(409, 'Signalement déjà traité')
      throw new ErreurHttp(404, 'Signalement introuvable')
    },
  }
}
