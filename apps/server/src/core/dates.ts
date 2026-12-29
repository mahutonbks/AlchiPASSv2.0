const FUSEAU = 'Europe/Paris'
const formatJour = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit',
})
const formatDecalage = new Intl.DateTimeFormat('en-US', { timeZone: FUSEAU, timeZoneName: 'longOffset' })

/** Jour AAAA-MM-JJ à Paris. */
export function jourParis(ms: number): string {
  return formatJour.format(ms)
}

function decalageParis(ms: number): number {
  const [, signe, heures] = /GMT([+-])(\d{2})/.exec(formatDecalage.format(ms)) ?? []
  return (signe === '-' ? -1 : 1) * Number(heures ?? 0) * 3_600_000
}

/** Instant correspondant à HH:MM ce jour-là à Paris. */
export function instantParis(jour: string, heure: string): number {
  const utc = Date.parse(`${jour}T${heure}:00Z`)
  // Second calcul : le premier peut tomber de l'autre côté d'un changement d'heure.
  return utc - decalageParis(utc - decalageParis(utc))
}

export function debutJourParis(jour: string): number {
  return instantParis(jour, '00:00')
}

export function ajouterJours(jour: string, n: number): string {
  return new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}
