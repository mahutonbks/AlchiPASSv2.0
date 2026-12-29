import { useSyncExternalStore } from 'react'
import { api, ErreurApi } from '@alchipass/commun/api.ts'
import type { Epi } from '@alchipass/commun/types.ts'
import { ecrire, lire } from './stockage.ts'

/** Pointage fait sur ce téléphone, gardé jusqu'à ce que le serveur l'ait accepté ou refusé. */
export type EnAttente = {
  cle: string
  salarieId: number
  type: 'DEBUT_PAUSE' | 'FIN_PAUSE'
  epi?: Epi
  faitLe: number
  /** Motif du refus : la ligne reste affichée tant que le salarié ne l'a pas lue. */
  refus?: string
}

const CLE = 'alchipass.file'
const abonnes = new Set<() => void>()
let file = lire<EnAttente[]>(CLE) ?? []

function changer(nouvelle: EnAttente[]): void {
  file = nouvelle
  ecrire(CLE, file)
  abonnes.forEach((prevenir) => prevenir())
}

// Un autre onglet a modifié la file.
window.addEventListener('storage', (e) => {
  if (e.key !== CLE) return
  file = lire<EnAttente[]>(CLE) ?? []
  abonnes.forEach((prevenir) => prevenir())
})

export function useFile(salarieId?: number): EnAttente[] {
  const tous = useSyncExternalStore(
    (prevenir) => { abonnes.add(prevenir); return () => abonnes.delete(prevenir) },
    () => file,
  )
  return salarieId === undefined ? tous : tous.filter((p) => p.salarieId === salarieId)
}

export function ajouter(pointage: Pick<EnAttente, 'salarieId' | 'type' | 'epi'>): void {
  changer([...file, { ...pointage, cle: crypto.randomUUID(), faitLe: Date.now() }])
}

export function retirer(cle: string): void {
  changer(file.filter((p) => p.cle !== cle))
}

export const aEnvoyer = (salarieId: number) => file.filter((p) => p.salarieId === salarieId && !p.refus)

let enCours: Promise<void> | undefined

/** Envoie dans l'ordre et s'arrête à la première coupure ; un renvoi ne crée pas de doublon. */
export function synchroniser(salarieId: number): Promise<void> {
  enCours ??= envoyer(salarieId).finally(() => { enCours = undefined })
  return enCours
}

async function envoyer(salarieId: number): Promise<void> {
  for (let p = aEnvoyer(salarieId)[0]; p; p = aEnvoyer(salarieId)[0]) {
    const { cle, type, epi, faitLe } = p
    try {
      // Une durée plutôt qu'une heure : l'horloge du téléphone peut être déréglée.
      await api('POST', '/pointages', { type, epi, envoi: { cle, ilYaMs: Math.max(0, Date.now() - faitLe) } })
      retirer(cle)
    } catch (err) {
      const definitif = err instanceof ErreurApi && [400, 403, 409].includes(err.status)
      if (!definitif) return
      changer(file.map((x) => (x.cle === cle ? { ...x, refus: err.message } : x)))
    }
  }
}
