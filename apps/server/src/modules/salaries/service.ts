import { traduireContrainte, type Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import { creerSalariesRepository, type DonneesSalarie, type Salarie, type Site } from './repository.ts'

export type SalariesService = ReturnType<typeof creerSalariesService>

export function creerSalariesService(db: Db) {
  const repo = creerSalariesRepository(db)

  function avecContraintes<T>(action: () => T): T {
    try {
      return action()
    } catch (err) {
      return traduireContrainte(err, 'Nom de site déjà utilisé', 'Site introuvable')
    }
  }

  return {
    sites: repo.sites,
    creerSite: (nom: string): Site => ({ id: avecContraintes(() => repo.insererSite(nom)), nom }),
    renommerSite(id: number, nom: string): Site {
      if (!avecContraintes(() => repo.renommerSite(id, nom))) throw new ErreurHttp(404, 'Site introuvable')
      return { id, nom }
    },

    salaries: repo.salaries,
    estActif: repo.estActif,
    profil: repo.profil,
    creer: (donnees: DonneesSalarie): Salarie => ({ id: avecContraintes(() => repo.inserer(donnees)), ...donnees }),
    /** Un salarié ne se supprime pas, il se désactive : ses pointages doivent rester. */
    modifier(id: number, donnees: DonneesSalarie): Salarie {
      if (!avecContraintes(() => repo.modifier(id, donnees))) throw new ErreurHttp(404, 'Salarié introuvable')
      return { id, ...donnees }
    },
  }
}
