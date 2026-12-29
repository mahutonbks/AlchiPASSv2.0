import { ErreurApi } from '@alchipass/commun/api.ts'
import type { Epi, TypePointage } from '@alchipass/commun/types.ts'
import { DUREE_MAX_POSTE, SUIVANTS, TYPES } from '../../server/src/modules/pointages/postes.ts'
import { envoyerSecours } from './borne.ts'

/** Pointage fait pendant une panne : casque seul, vérifié ensuite par les RH. */
export type Secours = {
  cle: string
  uid: string
  type: TypePointage
  epi?: Epi | undefined
  faitLe: number
  /** Refusé par le serveur comme invalide : gardé, mais plus renvoyé. */
  rejete?: true
}

const CLE = 'alchipass.secours'
const lire = (): Secours[] => JSON.parse(localStorage.getItem(CLE) ?? '[]')
const ecrire = (file: Secours[]) => localStorage.setItem(CLE, JSON.stringify(file))

export const estPanne = (err: unknown) => err instanceof ErreurApi && (err.status === 0 || err.status >= 500)

export function ajouterSecours(uid: string, type: TypePointage, epi: Epi | undefined): Secours {
  const pointage = { cle: crypto.randomUUID(), uid, type, epi, faitLe: Date.now() }
  ecrire([...lire(), pointage])
  return pointage
}

/** Sans réseau, la borne ne connaît que ce qu'elle a elle-même enregistré. */
export function possiblesSecours(uid: string): readonly TypePointage[] {
  const dernier = lire().findLast((p) => p.uid === uid && Date.now() - p.faitLe < DUREE_MAX_POSTE)
  return dernier ? SUIVANTS[dernier.type] : TYPES
}

let enCours = false

/** Envoie dans l'ordre et s'arrête à la première coupure. */
export async function synchroniserSecours(): Promise<void> {
  if (enCours) return
  enCours = true
  try {
    for (let p = lire().find((x) => !x.rejete); p; p = lire().find((x) => !x.rejete)) {
      const { cle, uid, type, epi, faitLe } = p
      try {
        await envoyerSecours({ uid, type, epi, envoi: { cle, ilYaMs: Math.max(0, Date.now() - faitLe) } })
        ecrire(lire().filter((x) => x.cle !== cle))
      } catch (err) {
        if (!(err instanceof ErreurApi && err.status === 400)) return
        console.error('Pointage de secours rejeté', p)
        ecrire(lire().map((x) => (x.cle === cle ? { ...x, rejete: true } : x)))
      }
    }
  } finally {
    enCours = false
  }
}
