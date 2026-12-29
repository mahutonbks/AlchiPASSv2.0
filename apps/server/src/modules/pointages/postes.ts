import { jourParis } from '../../core/dates.ts'

export const TYPES = ['ARRIVEE', 'DEBUT_PAUSE', 'FIN_PAUSE', 'DEPART'] as const
export type TypePointage = (typeof TYPES)[number]
export type Epi = { gilet: boolean; bottes: boolean; casque: boolean }
export type PointageEffectif = {
  source: 'POINTAGE' | 'CORRECTION'
  id: number
  type: TypePointage
  horodatage: number
  /** Absent pour une pause, un départ ou une ligne ajoutée par les RH. */
  epi: Epi | null
  /** Fait sans réseau : l'heure vient de l'appareil. */
  horsLigne: boolean
}

/** Au-delà, un départ est considéré comme oublié. */
export const DUREE_MAX_POSTE = 16 * 3_600_000

export const SUIVANTS: Record<TypePointage, readonly TypePointage[]> = {
  ARRIVEE: ['DEBUT_PAUSE', 'DEPART'],
  DEBUT_PAUSE: ['FIN_PAUSE'],
  FIN_PAUSE: ['DEBUT_PAUSE', 'DEPART'],
  DEPART: ['ARRIVEE'],
}

type Poste = [PointageEffectif, ...PointageEffectif[]]

/** Découpe des pointages triés en postes ; un poste peut passer minuit. */
function grouper(pointages: PointageEffectif[]): Poste[] {
  const postes: Poste[] = []
  for (const p of pointages) {
    const poste = postes.at(-1)
    const suite = poste && p.type !== 'ARRIVEE' && poste.at(-1)?.type !== 'DEPART'
      && p.horodatage - poste[0].horodatage <= DUREE_MAX_POSTE
    if (suite) poste.push(p)
    else postes.push([p])
  }
  return postes
}

function estOuvert(poste: Poste, maintenant: number): boolean {
  return poste[0].type === 'ARRIVEE' && poste.at(-1)?.type !== 'DEPART'
    && maintenant - poste[0].horodatage <= DUREE_MAX_POSTE
}

export type PosteResume = ReturnType<typeof resumerPostes>[number]

/** Types acceptés maintenant, d'après les pointages des dernières DUREE_MAX_POSTE. */
export function typesPossibles(recents: PointageEffectif[], maintenant: number): readonly TypePointage[] {
  const poste = grouper(recents).at(-1)
  const dernier = poste && estOuvert(poste, maintenant) ? poste.at(-1) : undefined
  return SUIVANTS[dernier?.type ?? 'DEPART']
}

export function resumerPostes(pointages: PointageEffectif[], maintenant: number) {
  const postes = grouper(pointages)
  return postes.map((poste, i) => {
    const enCours = i === postes.length - 1 && estOuvert(poste, maintenant)
    let anomalie = poste[0].type !== 'ARRIVEE' || (!enCours && poste.at(-1)?.type !== 'DEPART')
    let travail = 0
    let pause = 0
    poste.slice(1).forEach((p, j) => {
      const precedent = poste[j]!
      const duree = p.horodatage - precedent.horodatage
      if (!SUIVANTS[precedent.type].includes(p.type)) anomalie = true
      else if (p.type === 'FIN_PAUSE') pause += duree
      else travail += duree
    })
    return {
      jour: jourParis(poste[0].horodatage),
      minutesTravail: Math.floor(travail / 60_000),
      minutesPause: Math.floor(pause / 60_000),
      enCours,
      anomalie,
      pointages: poste.map((p) => ({ ...p, horodatage: new Date(p.horodatage).toISOString() })),
    }
  })
}
