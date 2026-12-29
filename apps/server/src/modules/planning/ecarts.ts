import { ajouterJours, instantParis } from '../../core/dates.ts'
import type { PosteResume } from '../pointages/postes.ts'
import type { JourPlanning } from './repository.ts'

const TOLERANCE = 5 * 60_000

export type Ecart = {
  jour: string
  type: 'RETARD' | 'DEPART_ANTICIPE' | 'ABSENT' | 'HORS_PLANNING' | 'POINTAGE_INCOHERENT'
  /** Durée du retard ou de l'avance, sinon null. */
  minutes: number | null
}

export function horaires(jour: string, debut: string, fin: string): { debut: number; fin: number } {
  return {
    debut: instantParis(jour, debut),
    fin: instantParis(fin < debut ? ajouterJours(jour, 1) : jour, fin),
  }
}

/** Compare le planning et les postes d'un même salarié. */
export function comparer(planning: JourPlanning[], postes: PosteResume[], maintenant: number): Ecart[] {
  const jours = [...new Set([...planning.map((p) => p.jour), ...postes.map((p) => p.jour)])].sort()
  return jours.flatMap((jour) => {
    const ecarts: Ecart[] = []
    const ajouter = (type: Ecart['type'], ms?: number) => {
      ecarts.push({ jour, type, minutes: ms === undefined ? null : Math.floor(ms / 60_000) })
    }
    const duJour = postes.filter((p) => p.jour === jour)
    if (duJour.some((p) => p.anomalie)) ajouter('POINTAGE_INCOHERENT')

    const prevu = planning.find((p) => p.jour === jour)
    if (!prevu?.debut || !prevu.fin) {
      if (duJour.length > 0) ajouter('HORS_PLANNING')
      return ecarts
    }
    const { debut, fin } = horaires(jour, prevu.debut, prevu.fin)
    if (duJour.length === 0) {
      if (maintenant > debut + TOLERANCE) ajouter('ABSENT')
      return ecarts
    }
    const arrivee = duJour[0]?.pointages[0]
    const dernier = duJour.at(-1)?.pointages.at(-1)
    if (arrivee?.type === 'ARRIVEE') {
      const retard = Date.parse(arrivee.horodatage) - debut
      if (retard > TOLERANCE) ajouter('RETARD', retard)
    }
    if (dernier?.type === 'DEPART') {
      const avance = fin - Date.parse(dernier.horodatage)
      if (avance > TOLERANCE) ajouter('DEPART_ANTICIPE', avance)
    }
    return ecarts
  })
}
