import { useCallback, useEffect, useState } from 'react'

type Methode = 'GET' | 'POST' | 'PUT' | 'DELETE'

export const SESSION_EXPIREE = 'alchipass:session-expiree'

export class ErreurApi extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T = void>(
  methode: Methode, chemin: string, corps?: unknown, entetes?: Record<string, string>,
): Promise<T> {
  const init: RequestInit = { method: methode, headers: { ...entetes } }
  if (corps !== undefined) {
    init.headers = { ...entetes, 'Content-Type': 'application/json' }
    init.body = JSON.stringify(corps)
  }
  let res: Response
  try {
    res = await fetch(`/api${chemin}`, init)
  } catch {
    throw new ErreurApi(0, 'Serveur injoignable')
  }
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T

  const { erreur } = await res.json().catch(() => ({})) as { erreur?: string }
  // Un refus de mot de passe est aussi un 401, sans que la session soit perdue.
  if (res.status === 401 && erreur === 'Connexion requise') window.dispatchEvent(new Event(SESSION_EXPIREE))
  throw new ErreurApi(res.status, erreur ?? `Erreur ${res.status}`)
}

export function messageErreur(err: unknown): string {
  return err instanceof Error ? err.message : 'Erreur inconnue'
}

/** Charge une ressource, la recharge si le chemin change ou toutes les intervalleMs. */
export function useDonnees<T>(chemin: string | null, intervalleMs?: number) {
  const [etat, setEtat] = useState<{ chemin: string | null; donnees?: T; erreur?: string }>({ chemin: null })
  const [version, setVersion] = useState(0)
  const recharger = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (chemin === null) return
    let annule = false
    api<T>('GET', chemin).then(
      (donnees) => { if (!annule) setEtat({ chemin, donnees }) },
      (err: unknown) => { if (!annule) setEtat({ chemin, erreur: messageErreur(err) }) },
    )
    return () => { annule = true }
  }, [chemin, version])

  useEffect(() => {
    if (!intervalleMs) return
    const minuteur = setInterval(recharger, intervalleMs)
    return () => clearInterval(minuteur)
  }, [intervalleMs, recharger])

  // Ne jamais montrer les données d'un autre chemin (autre salarié, autre semaine).
  const { donnees, erreur } = etat.chemin === chemin ? etat : { donnees: undefined, erreur: undefined }
  return { donnees, erreur, recharger }
}
