const FUSEAU = 'Europe/Paris'
const formatJour = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit',
})
const formatDecalage = new Intl.DateTimeFormat('en-US', { timeZone: FUSEAU, timeZoneName: 'longOffset' })

/** Jour AAAA-MM-JJ à Paris. */
export function jourParis(ms: number): string {
  return formatJour.format(ms)
}

/** Instant de minuit à Paris. Le changement d'heure a lieu à 1 h UTC, donc après. */
export function debutJourParis(jour: string): number {
  const minuitUtc = Date.parse(`${jour}T00:00:00Z`)
  const [, signe, heures] = /GMT([+-])(\d{2})/.exec(formatDecalage.format(minuitUtc)) ?? []
  return minuitUtc - (signe === '-' ? -1 : 1) * Number(heures ?? 0) * 3_600_000
}

export function ajouterJours(jour: string, n: number): string {
  return new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}
