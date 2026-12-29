import { useState } from 'react'
import { EQUIPEMENTS } from '@alchipass/commun/format.ts'
import type { Epi, TypePointage } from '@alchipass/commun/types.ts'
import { useTouches } from './clavier.ts'

type PropsPave = {
  titre: string
  longueurMax: number
  longueurExacte?: boolean
  masque?: boolean
  bloque: boolean
  valider: (valeur: string) => unknown
}

export function PaveNumerique({ titre, longueurMax, longueurExacte = false, masque = false, bloque, valider }: PropsPave) {
  const [valeur, setValeur] = useState('')
  const complet = longueurExacte ? valeur.length === longueurMax : valeur.length > 0
  const saisir = (touche: string) => {
    if (bloque) return
    if (touche === 'Backspace') setValeur(valeur.slice(0, -1))
    else if (touche === 'Enter') {
      if (!complet) return
      setValeur('')
      valider(valeur)
    } else if (/^\d$/.test(touche) && valeur.length < longueurMax) setValeur(valeur + touche)
  }
  useTouches(saisir)
  return (
    <>
      <h1>{titre}</h1>
      <output className="saisie" aria-label={masque ? `${valeur.length} chiffres saisis` : undefined}>
        {masque ? '●'.repeat(valeur.length) : valeur}
      </output>
      <div className="pave">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
          <button key={n} disabled={bloque} onClick={() => saisir(n)}>{n}</button>
        ))}
        <button disabled={bloque} aria-label="Effacer le dernier chiffre" onClick={() => saisir('Backspace')}>⌫</button>
        <button disabled={bloque} onClick={() => saisir('0')}>0</button>
        <button className="principal" disabled={bloque || !complet} onClick={() => saisir('Enter')}>OK</button>
      </div>
    </>
  )
}

const ACTIONS: Record<TypePointage, string> = {
  ARRIVEE: 'J’arrive', DEBUT_PAUSE: 'Je prends ma pause', FIN_PAUSE: 'Je reviens de pause', DEPART: 'Je pars',
}

type PropsAction = { possibles: readonly TypePointage[]; bloque: boolean; choisir: (type: TypePointage) => void }

export function ChoixAction({ possibles, bloque, choisir }: PropsAction) {
  useTouches((touche) => {
    const type = possibles[Number(touche) - 1]
    if (type && !bloque) choisir(type)
  })
  return (
    <>
      <h1>Que voulez-vous faire ?</h1>
      <div className="grands-choix">
        {possibles.map((type, i) => (
          <button key={type} className="principal" disabled={bloque} onClick={() => choisir(type)}>
            <small>{i + 1}</small> {ACTIONS[type]}
          </button>
        ))}
      </div>
    </>
  )
}

export function ChoixEpi({ bloque, valider }: { bloque: boolean; valider: (epi: Epi) => void }) {
  const [epi, setEpi] = useState<Epi>({ gilet: false, bottes: false, casque: false })
  const basculer = (cle: keyof Epi) => setEpi({ ...epi, [cle]: !epi[cle] })
  useTouches((touche) => {
    const equipement = EQUIPEMENTS[Number(touche) - 1]
    if (equipement) basculer(equipement[0])
    else if (touche === 'Enter' && !bloque) valider(epi)
  })
  const complet = EQUIPEMENTS.every(([cle]) => epi[cle])
  return (
    <>
      <h1>Que portez-vous ?</h1>
      <div className="grands-choix">
        {EQUIPEMENTS.map(([cle, texte], i) => (
          <button key={cle} aria-pressed={epi[cle]} onClick={() => basculer(cle)}>
            <small>{i + 1}</small> {epi[cle] ? '✓ ' : ''}{texte}
          </button>
        ))}
      </div>
      <p>{complet ? 'Équipement complet.' : 'Tout équipement manquant sera signalé aux RH.'}</p>
      <button className="principal valider" disabled={bloque} onClick={() => valider(epi)}>Valider</button>
    </>
  )
}

export function ChoixNote({ bloque, choisir }: { bloque: boolean; choisir: (note: number) => void }) {
  useTouches((touche) => { if (/^[1-5]$/.test(touche) && !bloque) choisir(Number(touche)) })
  return (
    <>
      <p>Comment s’est passée votre journée ? 1 : très mal, 5 : très bien.</p>
      <div className="grands-choix">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} disabled={bloque} onClick={() => choisir(n)}>{n}</button>)}
      </div>
    </>
  )
}
