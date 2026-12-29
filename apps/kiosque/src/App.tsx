import { useCallback, useEffect, useState } from 'react'
import { api, ErreurApi, messageErreur, SESSION_EXPIREE } from '@alchipass/commun/api.ts'
import { Champ, Erreur, Formulaire, useAction } from '@alchipass/commun/composants.tsx'
import { heure } from '@alchipass/commun/format.ts'
import type { Epi, TypePointage } from '@alchipass/commun/types.ts'
import { connecterCompte, connecterSalarie, identifier, lireJeton, retenirJeton, verifierBorne } from './borne.ts'
import { useLecteur } from './clavier.ts'
import { ajouterSecours, estPanne, possiblesSecours, synchroniserSecours } from './secours.ts'
import { ChoixAction, ChoixEpi, ChoixNote, PaveNumerique } from './ecrans.tsx'

type Ecran =
  | { nom: 'veille'; erreur?: string }
  | { nom: 'numero' }
  | { nom: 'pin'; salarieId: number; prenom?: string }
  | { nom: 'motDePasse'; identifiant: string }
  // uid : mode secours, réseau coupé, casque seul.
  | { nom: 'action'; possibles: readonly TypePointage[]; uid?: string | undefined }
  | { nom: 'epi'; type: 'ARRIVEE' | 'FIN_PAUSE'; uid?: string | undefined }
  | { nom: 'fait'; message: string; avis: boolean }

const VEILLE: Ecran = { nom: 'veille' }
const SURVEILLANCE = 30_000
const INACTIVITE = 30_000
const DUREE_CONFIRMATION = 4_000

const CONFIRMATIONS: Record<TypePointage, string> = {
  ARRIVEE: 'Arrivée enregistrée', DEBUT_PAUSE: 'Pause commencée', FIN_PAUSE: 'Pause terminée', DEPART: 'Départ enregistré',
}

export function App() {
  const [configuree, setConfiguree] = useState(() => lireJeton() !== null)
  const [panne, setPanne] = useState<string>()

  const surveiller = useCallback(async () => {
    try {
      await verifierBorne()
      setPanne(undefined)
      await synchroniserSecours()
    } catch (err) {
      if (err instanceof ErreurApi && err.status === 401) setConfiguree(false)
      else setPanne(messageErreur(err))
    }
  }, [])

  useEffect(() => {
    if (!configuree) return
    void surveiller()
    const minuteur = setInterval(() => { void surveiller() }, SURVEILLANCE)
    return () => clearInterval(minuteur)
  }, [configuree, surveiller])

  if (!configuree) return <Installation installee={() => setConfiguree(true)} />
  return <Borne panne={panne} />
}

function Installation({ installee }: { installee: () => void }) {
  return (
    <main className="connexion">
      <h1>Installer la borne</h1>
      {lireJeton() && <p className="erreur">Cette borne n’est plus autorisée. Il lui faut un nouveau jeton.</p>}
      <Formulaire bouton="Enregistrer" envoyer={async (d) => {
        const jeton = String(d.get('jeton')).trim()
        await verifierBorne(jeton)
        retenirJeton(jeton)
        installee()
      }}>
        <Champ libelle="Jeton de la borne (Administration, Configuration, Bornes)">
          <input name="jeton" type="password" autoComplete="off" required autoFocus />
        </Champ>
      </Formulaire>
    </main>
  )
}

function Borne({ panne }: { panne: string | undefined }) {
  const [ecran, setEcran] = useState<Ecran>(VEILLE)
  const [cle, setCle] = useState(() => crypto.randomUUID())
  const { erreur, enCours, executer, effacer } = useAction()

  const terminer = useCallback((message?: string) => {
    setEcran(message ? { nom: 'veille', erreur: message } : VEILLE)
    // Sans réseau, la session s'éteint seule au bout de 5 minutes.
    api('POST', '/auth/deconnexion').catch(() => undefined)
  }, [])

  // Retour à l'accueil si la personne s'en va.
  useEffect(() => {
    if (ecran.nom === 'veille') return
    const delai = ecran.nom === 'fait' && !ecran.avis ? DUREE_CONFIRMATION : INACTIVITE
    let minuteur = setTimeout(terminer, delai)
    const relancer = () => {
      clearTimeout(minuteur)
      minuteur = setTimeout(terminer, delai)
    }
    window.addEventListener('pointerdown', relancer)
    window.addEventListener('keydown', relancer)
    return () => {
      clearTimeout(minuteur)
      window.removeEventListener('pointerdown', relancer)
      window.removeEventListener('keydown', relancer)
    }
  }, [ecran, terminer])

  useEffect(() => {
    const surExpiration = () => setEcran((e) =>
      e.nom === 'veille' ? e : { nom: 'veille', erreur: 'Session expirée, recommencez.' })
    window.addEventListener(SESSION_EXPIREE, surExpiration)
    return () => window.removeEventListener(SESSION_EXPIREE, surExpiration)
  }, [])

  const lirePuce = async (uid: string) => {
    effacer() // erreur laissée par la personne précédente
    try {
      const qui = await identifier(uid)
      setEcran(qui.type === 'COMPTE'
        ? { nom: 'motDePasse', identifiant: qui.identifiant }
        : { nom: 'pin', salarieId: qui.salarieId, prenom: qui.prenom })
    } catch (err) {
      setEcran(estPanne(err)
        ? { nom: 'action', possibles: possiblesSecours(uid), uid }
        : { nom: 'veille', erreur: messageErreur(err) })
    }
  }

  const connecter = (salarieId: number, pin: string) => executer(async () => {
    await connecterSalarie(salarieId, pin)
    setCle(crypto.randomUUID())
    setEcran({ nom: 'action', possibles: await api<TypePointage[]>('GET', '/pointages/possibles') })
  })

  const pointer = (type: TypePointage, epi?: Epi) => executer(async () => {
    // La même clé sert si la personne réessaie après une coupure : pas de double pointage.
    const { horodatage } = await api<{ horodatage: string }>('POST', '/pointages', { type, epi, envoi: { cle, ilYaMs: 0 } })
    setEcran({ nom: 'fait', message: `${CONFIRMATIONS[type]} à ${heure(horodatage)}`, avis: type === 'DEPART' })
  })

  const enregistrer = (uid: string | undefined, type: TypePointage, epi?: Epi) => {
    if (uid === undefined) return void pointer(type, epi)
    const { faitLe } = ajouterSecours(uid, type, epi)
    const message = `${CONFIRMATIONS[type]} à ${heure(new Date(faitLe).toISOString())}, à vérifier par les RH`
    setEcran({ nom: 'fait', message, avis: false })
  }

  const choisir = (type: TypePointage, uid: string | undefined) => {
    if (type === 'ARRIVEE' || type === 'FIN_PAUSE') setEcran({ nom: 'epi', type, uid })
    else enregistrer(uid, type)
  }

  if (ecran.nom === 'veille') {
    return <Veille panne={panne} erreur={ecran.erreur} surPuce={(uid) => { void lirePuce(uid) }}
      sansCasque={() => { effacer(); setEcran({ nom: 'numero' }) }} />
  }
  return (
    <main className="etape">
      {ecran.nom === 'numero' && (
        <PaveNumerique key="numero" titre="Votre numéro de salarié" longueurMax={6} bloque={false}
          valider={(n) => setEcran({ nom: 'pin', salarieId: Number(n) })} />
      )}
      {ecran.nom === 'pin' && (
        <PaveNumerique key="pin" titre={ecran.prenom ? `Bonjour ${ecran.prenom}, votre PIN` : 'Votre PIN'}
          longueurMax={6} longueurExacte masque bloque={enCours}
          valider={(pin) => connecter(ecran.salarieId, pin)} />
      )}
      {ecran.nom === 'motDePasse' && (
        <Formulaire bouton="Ouvrir l’administration" envoyer={async (d) => {
          await connecterCompte(ecran.identifiant, String(d.get('motDePasse')))
          sessionStorage.setItem('alchipass.depuis-borne', '1')
          window.location.assign('/admin/')
        }}>
          <h1>Compte « {ecran.identifiant} »</h1>
          <Champ libelle="Mot de passe">
            <input name="motDePasse" type="password" autoComplete="off" required autoFocus />
          </Champ>
        </Formulaire>
      )}
      {ecran.nom === 'action' && (
        <ChoixAction possibles={ecran.possibles} bloque={enCours} choisir={(type) => choisir(type, ecran.uid)} />
      )}
      {ecran.nom === 'epi' && (
        <ChoixEpi bloque={enCours} valider={(epi) => enregistrer(ecran.uid, ecran.type, epi)} />
      )}
      {ecran.nom === 'fait' && (
        <>
          <h1 className="reussi" role="status">✓ {ecran.message}</h1>
          {ecran.avis && (
            <ChoixNote bloque={enCours} choisir={(note) => {
              void executer(async () => {
                await api('POST', '/avis/moi', { note })
                setEcran({ nom: 'fait', message: 'Merci, à bientôt', avis: false })
              })
            }} />
          )}
        </>
      )}
      <Erreur message={erreur} />
      <button className="quitter" onClick={() => terminer()}>{ecran.nom === 'fait' ? 'Terminer' : 'Annuler'}</button>
      <Echappement quitter={terminer} />
    </main>
  )
}

function Echappement({ quitter }: { quitter: () => void }) {
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape') quitter() }
    window.addEventListener('keydown', surTouche)
    return () => window.removeEventListener('keydown', surTouche)
  }, [quitter])
  return null
}

type PropsVeille = {
  panne: string | undefined
  erreur: string | undefined
  surPuce: (uid: string) => void
  sansCasque: () => void
}

const formatJour = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long',
})

function Veille({ panne, erreur, surPuce, sansCasque }: PropsVeille) {
  const [maintenant, setMaintenant] = useState(() => new Date())
  useEffect(() => {
    const minuteur = setInterval(() => setMaintenant(new Date()), 1000)
    return () => clearInterval(minuteur)
  }, [])
  useLecteur(surPuce)
  return (
    <main className="veille">
      <img src="/kiosque/logo.png" alt="AlchiPASS" />
      <time>{heure(maintenant.toISOString())}</time>
      <p className="date">{formatJour.format(maintenant)}</p>
      <h1>Présentez votre casque</h1>
      {panne && <p className="erreur" role="alert">Mode secours ({panne}) : les RH vérifieront votre pointage.</p>}
      <Erreur message={erreur} />
      {!panne && <button onClick={sansCasque}>Je n’ai pas mon casque</button>}
    </main>
  )
}
