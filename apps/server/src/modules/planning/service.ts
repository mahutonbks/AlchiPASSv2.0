import { ajouterJours } from '../../core/dates.ts'
import { traduireContrainte, type Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import type { Periode } from '../../core/periode.ts'
import type { PointagesService } from '../pointages/service.ts'
import type { SalariesService } from '../salaries/service.ts'
import { comparer } from './ecarts.ts'
import {
  creerPlanningRepository, type Creneau, type DonneesPause, type JourPlanning, type Pause,
} from './repository.ts'

export type PlanningService = ReturnType<typeof creerPlanningService>

type Dependances = {
  salaries: Pick<SalariesService, 'salaries'>
  pointages: Pick<PointagesService, 'postes'>
}

export function creerPlanningService(
  db: Db, { salaries, pointages }: Dependances, horloge: () => number = Date.now,
) {
  const repo = creerPlanningRepository(db)

  return {
    tous: ({ du, au }: Periode) => repo.tous(du, au),
    duSalarie: (salarieId: number, { du, au }: Periode) => repo.duSalarie(salarieId, du, au),

    /** Écarts des salariés actifs entre le planning et les pointages. */
    ecarts(periode: Periode) {
      const prevus = Map.groupBy(repo.tous(periode.du, periode.au), (p) => p.salarieId)
      return salaries.salaries().filter((s) => s.actif).flatMap(({ id }) =>
        comparer(prevus.get(id) ?? [], pointages.postes(id, periode), horloge())
          .map((ecart) => ({ salarieId: id, ...ecart })))
    },

    /** Remplace la semaine ; creneaux va du lundi au dimanche, null = jour non travaillé. */
    definirSemaine(salarieId: number, lundi: string, creneaux: (Creneau | null)[]): JourPlanning[] {
      const jours = creneaux.flatMap((c, i) => c === null ? [] : [{
        salarieId,
        jour: ajouterJours(lundi, i),
        nature: c.nature,
        debut: c.nature === 'TRAVAIL' ? c.debut : null,
        fin: c.nature === 'TRAVAIL' ? c.fin : null,
      }])
      try {
        repo.remplacer(salarieId, lundi, ajouterJours(lundi, 6), jours)
      } catch (err) {
        traduireContrainte(err, 'Jour déjà planifié', 'Salarié introuvable')
      }
      return jours
    },

    /** Copie les horaires des salariés actifs, sans les congés ni écraser un jour déjà rempli. */
    copierSemaine(de: string, vers: string): number {
      const decalage = (Date.parse(vers) - Date.parse(de)) / 86_400_000
      return repo.copier(decalage, de, ajouterJours(de, 6))
    },

    pauses: repo.pauses,
    creerPause: (donnees: DonneesPause): Pause => ({ id: repo.insererPause(donnees), ...donnees }),
    modifierPause(id: number, donnees: DonneesPause): Pause {
      const pause = { id, ...donnees }
      if (!repo.modifierPause(pause)) throw new ErreurHttp(404, 'Pause introuvable')
      return pause
    },
    supprimerPause(id: number): void {
      if (!repo.supprimerPause(id)) throw new ErreurHttp(404, 'Pause introuvable')
    },
  }
}
