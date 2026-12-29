import { ajouterJours, jourParis } from '../../server/src/core/dates.ts'
import type { Ecart, Epi, Salarie, TypePointage } from './types.ts'

export { ajouterJours, instantParis, jourParis } from '../../server/src/core/dates.ts'

const PARIS = 'Europe/Paris'
const formatHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit' })
const formatDate = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const formatInstant = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, dateStyle: 'short', timeStyle: 'short' })

export const aujourdhui = () => jourParis(Date.now())
export const heure = (iso: string) => formatHeure.format(new Date(iso))
export const dateCourte = (jour: string) => formatDate.format(new Date(`${jour}T00:00:00Z`))
export const instant = (iso: string) => formatInstant.format(new Date(iso))

export function lundiDe(jour: string): string {
  return ajouterJours(jour, -((new Date(`${jour}T00:00:00Z`).getUTCDay() + 6) % 7))
}

export function duree(minutes: number): string {
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
}

export function nommer(salaries: Salarie[] | undefined): (id: number) => string {
  const noms = new Map(salaries?.map((s) => [s.id, `${s.prenom} ${s.nom}`]))
  return (id) => noms.get(id) ?? `Salarié n° ${id}`
}

export const LIBELLE_POINTAGE: Record<TypePointage, string> = {
  ARRIVEE: 'Arrivée', DEBUT_PAUSE: 'Début de pause', FIN_PAUSE: 'Retour de pause', DEPART: 'Départ',
}
export const LIBELLE_FONCTION: Record<Salarie['fonction'], string> = {
  OPERATEUR: 'Opérateur', COLLECTEUR: 'Collecteur',
}

const LIBELLE_ECART: Record<Ecart['type'], string> = {
  RETARD: 'Retard',
  DEPART_ANTICIPE: 'Départ anticipé',
  ABSENT: 'Absent',
  HORS_PLANNING: 'Hors planning',
  POINTAGE_INCOHERENT: 'Pointage à vérifier',
}
export const decrireEcart = ({ type, minutes }: Ecart) =>
  minutes === null ? LIBELLE_ECART[type] : `${LIBELLE_ECART[type]} de ${duree(minutes)}`

const EQUIPEMENTS = [['gilet', 'Gilet'], ['bottes', 'Bottes'], ['casque', 'Casque']] as const
export { EQUIPEMENTS }
/** Noms des équipements dont la valeur est celle demandée. */
export const listerEpi = (epi: Epi, valeur: boolean) =>
  EQUIPEMENTS.filter(([cle]) => epi[cle] === valeur).map(([, nom]) => nom).join(', ')
