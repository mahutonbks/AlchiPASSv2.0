/** Lecture tolérante : un stockage vide ou abîmé ne doit pas bloquer l'application. */
export function lire<T>(cle: string): T | undefined {
  try {
    return JSON.parse(localStorage.getItem(cle) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

export function ecrire(cle: string, valeur: unknown): void {
  if (valeur === undefined) localStorage.removeItem(cle)
  else localStorage.setItem(cle, JSON.stringify(valeur))
}
