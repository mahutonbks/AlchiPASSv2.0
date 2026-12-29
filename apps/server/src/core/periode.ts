import { z } from 'zod'

const JOURS_MAX = 62

export type Periode = { du: string; au: string }

export const champsPeriode = { du: z.iso.date(), au: z.iso.date() }

export function periodeValide({ du, au }: Periode): boolean {
  const jours = (Date.parse(au) - Date.parse(du)) / 86_400_000
  return jours >= 0 && jours < JOURS_MAX
}

export const periode = z.object(champsPeriode).refine(periodeValide)
