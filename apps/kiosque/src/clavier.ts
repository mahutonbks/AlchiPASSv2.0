import { useEffect, useRef } from 'react'

const UID = /^(?:[0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/
/** Un lecteur tape bien plus vite qu'une personne : au-delà, c'est une nouvelle saisie. */
const PAUSE_MAX_MS = 200
/** Écart entre deux touches qu'une personne n'atteint pas. */
const RAFALE_MS = 40

/** Caractère de la touche physique, clavier américain. */
const parPosition = (code: string) => /^(?:Key|Digit|Numpad)([0-9A-Z])$/.exec(code)?.[1] ?? ''

function useClavier(surTouche: (e: KeyboardEvent) => void): void {
  const derniere = useRef(surTouche)
  useEffect(() => { derniere.current = surTouche })
  useEffect(() => {
    const ecouter = (e: KeyboardEvent) => derniere.current(e)
    window.addEventListener('keydown', ecouter)
    return () => window.removeEventListener('keydown', ecouter)
  }, [])
}

/** Puce lue par un lecteur qui se comporte comme un clavier : identifiant puis Entrée. */
export function useLecteur(surPuce: (uid: string) => void): void {
  const saisie = useRef({ caracteres: '', positions: '', le: 0 })
  useClavier((e) => {
    const s = saisie.current
    if (e.timeStamp - s.le > PAUSE_MAX_MS) Object.assign(s, { caracteres: '', positions: '' })
    s.le = e.timeStamp
    if (e.key !== 'Enter') {
      if (e.key.length === 1) s.caracteres += e.key.toUpperCase()
      s.positions += parPosition(e.code)
      return
    }
    // Lecteur réglé en clavier américain sur un système en français : « 1 » arrive comme « & ».
    const uid = [s.caracteres, s.positions].find((x) => UID.test(x))
    Object.assign(s, { caracteres: '', positions: '' })
    if (uid) {
      e.preventDefault()
      surPuce(uid)
    }
  })
}

/**
 * Touches d'un pavé numérique : '0' à '9', 'Enter', 'Backspace' ou 'Escape'.
 * Une rafale vient du lecteur : l'ignorer, sinon un casque présenté ici remplirait le PIN ou pointerait.
 */
export function useTouches(surTouche: (touche: string) => void): void {
  const attente = useRef({ le: -Infinity, minuteur: 0 })
  useEffect(() => () => clearTimeout(attente.current.minuteur), [])
  const action = useRef(surTouche)
  useEffect(() => { action.current = surTouche })
  useClavier((e) => {
    if (e.repeat) return
    const chiffre = /^\d$/.test(e.key) ? e.key : /^\d$/.test(parPosition(e.code)) ? parPosition(e.code) : undefined
    const touche = chiffre ?? (['Enter', 'Backspace', 'Escape'].includes(e.key) ? e.key : undefined)
    if (!touche) return
    e.preventDefault() // Entrée activerait aussi le bouton qui a le focus
    const a = attente.current
    const rafale = e.timeStamp - a.le < RAFALE_MS
    a.le = e.timeStamp
    clearTimeout(a.minuteur)
    if (!rafale) a.minuteur = window.setTimeout(() => action.current(touche), RAFALE_MS)
  })
}
