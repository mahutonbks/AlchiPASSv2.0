import { ajouterJours, jourParis } from '../../core/dates.ts'
import { traduireContrainte, type Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import type { AuthService } from '../auth/service.ts'
import type { PointagesService } from '../pointages/service.ts'
import type { SalariesService } from '../salaries/service.ts'
import {
  creerCasquesRepository, type Attribution, type Badge, type Casque, type DonneesCasque, type Porteur,
} from './repository.ts'

/** Qui se présente à la borne ; reste à le prouver par PIN ou mot de passe. */
export type Identite =
  | ({ type: 'SALARIE' } & Porteur)
  | { type: 'COMPTE'; identifiant: string; role: 'ADMIN' | 'RH' }

type Dependances = {
  auth: Pick<AuthService, 'comptes'>
  salaries: Pick<SalariesService, 'estActif'>
  pointages: Pick<PointagesService, 'posteOuvert'>
}

const DOUBLON = 'Numéro ou puce déjà utilisé'

export type CasquesService = ReturnType<typeof creerCasquesService>

export function creerCasquesService(
  db: Db,
  { auth, salaries, pointages }: Dependances,
  horloge: () => number = Date.now,
) {
  const repo = creerCasquesRepository(db)

  function avecContraintes<T>(siDoublon: string, action: () => T): T {
    try {
      return action()
    } catch (err) {
      return traduireContrainte(err, siDoublon, 'Casque ou salarié introuvable')
    }
  }

  /** Une puce désigne un casque ou un badge, jamais les deux. */
  function refuserSiBadge(uid: string): void {
    if (repo.badge(uid)) throw new ErreurHttp(409, DOUBLON)
  }

  /** Salarié à qui le casque est attribué à cet instant. */
  function porteurA(uid: string, instant: number): Porteur | undefined {
    const jour = jourParis(instant)
    const porteur = repo.porteur(uid, jour)
    if (porteur || repo.estAttribue(uid, jour)) return porteur
    // Poste de nuit : l'attribution de la veille vaut jusqu'au départ.
    const veille = repo.porteur(uid, ajouterJours(jour, -1))
    return veille && pointages.posteOuvert(veille.salarieId, instant) ? veille : undefined
  }

  const compteActif = (id: number) => auth.comptes().find((c) => c.id === id && c.actif)

  return {
    casques: repo.casques,
    porteur: porteurA,
    creer(donnees: DonneesCasque): Casque {
      refuserSiBadge(donnees.uid)
      return { id: avecContraintes(DOUBLON, () => repo.inserer(donnees)), ...donnees }
    },
    modifier(id: number, donnees: DonneesCasque): Casque {
      refuserSiBadge(donnees.uid)
      const casque = { id, ...donnees }
      if (!avecContraintes(DOUBLON, () => repo.modifier(casque))) {
        throw new ErreurHttp(404, 'Casque introuvable')
      }
      return casque
    },

    attributions: (jour = jourParis(horloge())) => repo.attributions(jour),
    attribuer(casqueId: number, salarieId: number, jour = jourParis(horloge())): Attribution {
      if (jour < jourParis(horloge())) throw new ErreurHttp(400, 'Ce jour est déjà passé')
      const casque = repo.casque(casqueId)
      if (!casque) throw new ErreurHttp(404, 'Casque introuvable')
      if (casque.etat !== 'ACTIF') throw new ErreurHttp(409, 'Ce casque n’est pas utilisable')
      if (!salaries.estActif(salarieId)) throw new ErreurHttp(404, 'Salarié introuvable ou désactivé')
      const id = avecContraintes('Casque déjà attribué ce jour-là', () => repo.attribuer(jour, casqueId, salarieId))
      return { id, jour, casqueId, salarieId }
    },
    retirer(id: number): void {
      if (!repo.retirer(id)) throw new ErreurHttp(404, 'Attribution introuvable')
    },

    badges: repo.badges,
    creerBadge(uid: string, accesId: number): Badge {
      if (!compteActif(accesId)) throw new ErreurHttp(404, 'Compte introuvable ou désactivé')
      if (repo.estUnCasque(uid)) throw new ErreurHttp(409, DOUBLON)
      return { id: avecContraintes(DOUBLON, () => repo.insererBadge(uid, accesId)), uid, accesId }
    },
    supprimerBadge(id: number): void {
      if (!repo.supprimerBadge(id)) throw new ErreurHttp(404, 'Badge introuvable')
    },

    /** Ne connecte pas : une puce se copie, un casque ou un badge se prête. */
    identifier(uid: string): Identite {
      const badge = repo.badge(uid)
      const compte = badge && compteActif(badge.accesId)
      if (compte) return { type: 'COMPTE', identifiant: compte.identifiant, role: compte.role }
      const porteur = porteurA(uid, horloge())
      if (porteur) return { type: 'SALARIE', ...porteur }
      throw new ErreurHttp(404, 'Puce inconnue ou casque non attribué aujourd’hui')
    },
  }
}
