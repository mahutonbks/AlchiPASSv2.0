import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { messageErreur } from './api.ts'

export function Erreur({ message }: { message: string | undefined }) {
  return message ? <p className="erreur" role="alert">{message}</p> : null
}

export function Carte({ titre, actions, children }: { titre: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="carte">
      <header className="carte-entete">
        <h2>{titre}</h2>
        {actions && <div className="actions">{actions}</div>}
      </header>
      {children}
    </section>
  )
}

export function Champ({ libelle, children }: { libelle: string; children: ReactNode }) {
  return <label className="champ"><span>{libelle}</span>{children}</label>
}

export function Pastille({ ton, children }: { ton: 'vert' | 'orange' | 'rouge' | 'gris'; children: ReactNode }) {
  return <span className={`pastille ${ton}`}>{children}</span>
}

type PropsTableau = { colonnes: string[]; vide: string; lignes: ReactNode[] | undefined }

/** lignes absentes : chargement en cours. */
export function Tableau({ colonnes, vide, lignes }: PropsTableau) {
  if (!lignes) return <p className="discret">Chargement…</p>
  if (lignes.length === 0) return <p className="discret">{vide}</p>
  return (
    <div className="defile">
      <table>
        <thead><tr>{colonnes.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
        <tbody>{lignes}</tbody>
      </table>
    </div>
  )
}

/** Exécute une action en affichant son erreur et en évitant les doubles clics. */
export function useAction() {
  const [erreur, setErreur] = useState<string>()
  const [enCours, setEnCours] = useState(false)
  async function executer(action: () => Promise<unknown>) {
    setEnCours(true)
    setErreur(undefined)
    try {
      await action()
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setEnCours(false)
    }
  }
  const effacer = useCallback(() => setErreur(undefined), [])
  return { erreur, enCours, executer, effacer }
}

type PropsFormulaire = {
  bouton: string
  envoyer: (donnees: FormData) => Promise<unknown>
  className?: string
  children: ReactNode
}

export function Formulaire({ bouton, envoyer, className = 'formulaire', children }: PropsFormulaire) {
  const { erreur, enCours, executer } = useAction()
  function soumettre(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formulaire = e.currentTarget
    const donnees = new FormData(formulaire)
    void executer(async () => {
      await envoyer(donnees)
      formulaire.reset()
    })
  }
  return (
    <form className={className} onSubmit={soumettre}>
      {children}
      <Erreur message={erreur} />
      <button className="principal" disabled={enCours}>{bouton}</button>
    </form>
  )
}

export function Dialogue({ titre, fermer, children }: { titre: string; fermer: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={fermer} aria-label={titre}>
      <header className="carte-entete">
        <h2>{titre}</h2>
        <button type="button" onClick={() => ref.current?.close()}>Fermer</button>
      </header>
      {children}
    </dialog>
  )
}

export type SecretAffiche = { titre: string; valeur: string; aide: string }

export function DialogueSecret({ secret, fermer }: { secret: SecretAffiche; fermer: () => void }) {
  return (
    <Dialogue titre={secret.titre} fermer={fermer}>
      <output className="secret">{secret.valeur}</output>
      <p>{secret.aide} Il ne sera plus jamais affiché.</p>
    </Dialogue>
  )
}

type Periode = { du: string; au: string }

export function ChoixPeriode({ periode, changer }: { periode: Periode; changer: (p: Periode) => void }) {
  return (
    <>
      <Champ libelle="Du">
        <input type="date" required value={periode.du} max={periode.au}
          onChange={(e) => { if (e.target.value) changer({ ...periode, du: e.target.value }) }} />
      </Champ>
      <Champ libelle="Au">
        <input type="date" required value={periode.au} min={periode.du}
          onChange={(e) => { if (e.target.value) changer({ ...periode, au: e.target.value }) }} />
      </Champ>
    </>
  )
}
