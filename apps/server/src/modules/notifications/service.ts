import { ajouterJours, instantParis, jourParis } from '../../core/dates.ts'
import type { Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import type { AvisService } from '../avis/service.ts'
import { horaires } from '../planning/ecarts.ts'
import type { PlanningService } from '../planning/service.ts'
import type { PointagesService } from '../pointages/service.ts'
import type { SalariesService } from '../salaries/service.ts'
import { creerNotificationsRepository, type TypeNotification } from './repository.ts'

const MINUTE = 60_000
const JOUR = 24 * 60 * MINUTE
const AVANCE_ARRIVEE = 10 * MINUTE
const AVANCE_PAUSE = 5 * MINUTE
/** Passé ce délai (serveur arrêté, par exemple), un rappel n'est plus créé. */
const FENETRE = 15 * MINUTE
const VALIDITE_RAPPEL = 30 * MINUTE

const MESSAGES: Record<TypeNotification, string> = {
  RAPPEL_ARRIVEE: 'Votre poste commence bientôt : pensez à pointer votre arrivée sur la borne.',
  RAPPEL_PAUSE: 'La pause approche : pensez à la pointer.',
  RAPPEL_FIN_PAUSE: 'La pause est terminée : pensez à pointer votre retour.',
  RAPPEL_DEPART: 'Votre poste est terminé : pensez à pointer votre départ sur la borne.',
  DEMANDE_AVIS: 'Comment s’est passée votre journée ? Donnez votre avis.',
}

type Dependances = {
  salaries: Pick<SalariesService, 'salaries'>
  planning: Pick<PlanningService, 'tous' | 'pauses'>
  pointages: Pick<PointagesService, 'etat' | 'jourTermine'>
  avis: Pick<AvisService, 'existe'>
}

export type NotificationsService = ReturnType<typeof creerNotificationsService>

export function creerNotificationsService(
  db: Db, { salaries, planning, pointages, avis }: Dependances, horloge: () => number = Date.now,
) {
  const repo = creerNotificationsRepository(db)

  return {
    /** À appeler régulièrement : crée les notifications arrivées à échéance. */
    planifier: db.transaction(() => {
      const maintenant = horloge()
      const jour = jourParis(maintenant)
      const prevus = planning.tous({ du: ajouterJours(jour, -1), au: ajouterJours(jour, 1) })
      const pauses = planning.pauses()
      repo.purger(maintenant - 7 * JOUR)

      for (const { id, fonction, actif } of salaries.salaries()) {
        if (!actif) continue
        const rappeler = (type: TypeNotification, cle: string, echeance: number) => {
          if (maintenant >= echeance && maintenant < echeance + FENETRE) {
            repo.inserer(id, type, cle, maintenant, echeance + VALIDITE_RAPPEL)
          }
        }

        // Un opérateur ne se connecte que sur une borne : un rappel ne l'atteindrait pas.
        if (fonction === 'COLLECTEUR') {
          const etat = pointages.etat(id)
          for (const p of prevus) {
            if (p.salarieId !== id || !p.debut || !p.fin) continue
            const { debut, fin } = horaires(p.jour, p.debut, p.fin)
            if (etat === 'ABSENT') rappeler('RAPPEL_ARRIVEE', p.jour, debut - AVANCE_ARRIVEE)
            else rappeler('RAPPEL_DEPART', p.jour, fin)
          }
          for (const pause of pauses) {
            const cle = `${jour}#${pause.id}`
            if (etat === 'PRESENT') rappeler('RAPPEL_PAUSE', cle, instantParis(jour, pause.debut) - AVANCE_PAUSE)
            if (etat === 'EN_PAUSE') rappeler('RAPPEL_FIN_PAUSE', cle, instantParis(jour, pause.fin))
          }
        }

        const termine = pointages.jourTermine(id)
        if (termine && !avis.existe(id, termine)) {
          repo.inserer(id, 'DEMANDE_AVIS', termine, maintenant, maintenant + JOUR)
        }
      }
    }),

    /** Notifications à envoyer aux téléphones ; chacune n'est rendue qu'une fois. */
    aPousser: db.transaction(() => {
      const maintenant = horloge()
      const nouvelles = repo.aPousser(maintenant)
      for (const { id } of nouvelles) repo.marquerPoussee(id, maintenant)
      return nouvelles
        .filter((n) => n.type !== 'DEMANDE_AVIS' || !avis.existe(n.salarieId, n.cle))
        .map(({ salarieId, type }) => ({ salarieId, type, message: MESSAGES[type] }))
    }),

    enCours: (salarieId: number) =>
      repo.enCours(salarieId, horloge())
        .filter((n) => n.type !== 'DEMANDE_AVIS' || !avis.existe(salarieId, n.cle))
        .map(({ id, type, creeLe }) => ({
          id, type, message: MESSAGES[type], creeLe: new Date(creeLe).toISOString(),
        })),

    lire(id: number, salarieId: number): void {
      if (!repo.lire(id, salarieId, horloge())) throw new ErreurHttp(404, 'Notification introuvable')
    },
  }
}
