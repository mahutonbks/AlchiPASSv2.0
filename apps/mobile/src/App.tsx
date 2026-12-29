import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { api, ErreurApi, SESSION_EXPIREE } from '@alchipass/commun/api.ts'
import { aEnvoyer, synchroniser } from './file.ts'
import { Accueil } from './pages/Accueil.tsx'
import { Connexion } from './pages/Connexion.tsx'
import { Equipements } from './pages/Equipements.tsx'
import { Heures } from './pages/Heures.tsx'
import { Planning } from './pages/Planning.tsx'
import { desactiverPush } from './push.ts'
import { ecrire, lire } from './stockage.ts'

export type Profil = { id: number; prenom: string; nom: string; site: string }
export type PropsPage = { profil: Profil }

type Onglet = { id: string; titre: string; Contenu: ComponentType<PropsPage> }

const ONGLETS: [Onglet, ...Onglet[]] = [
  { id: 'accueil', titre: 'Accueil', Contenu: Accueil },
  { id: 'planning', titre: 'Planning', Contenu: Planning },
  { id: 'heures', titre: 'Mes heures', Contenu: Heures },
  { id: 'equipements', titre: 'EPI', Contenu: Equipements },
]
const PROFIL = 'alchipass.profil'
export const POSSIBLES = 'alchipass.possibles'
const lireAncre = () => window.location.hash.slice(1)

export function App() {
  /** undefined : vérification en cours, null : non connecté. */
  const [profil, setProfil] = useState<Profil | null>()
  const [ancre, setAncre] = useState(lireAncre)

  const oublier = useCallback(() => {
    ecrire(PROFIL, undefined)
    ecrire(POSSIBLES, undefined)
    setProfil(null)
  }, [])

  const verifier = useCallback(async () => {
    try {
      const recu = await api<Profil>('GET', '/salaries/moi')
      ecrire(PROFIL, recu)
      setProfil(recu)
    } catch (err) {
      const refuse = err instanceof ErreurApi && (err.status === 401 || err.status === 403)
      if (refuse) oublier()
      else setProfil(lire<Profil>(PROFIL) ?? null) // hors ligne : dernier salarié connecté
    }
  }, [oublier])

  useEffect(() => {
    void verifier()
    const surAncre = () => setAncre(lireAncre())
    window.addEventListener('hashchange', surAncre)
    window.addEventListener(SESSION_EXPIREE, oublier)
    return () => {
      window.removeEventListener('hashchange', surAncre)
      window.removeEventListener(SESSION_EXPIREE, oublier)
    }
  }, [verifier, oublier])

  async function deconnecter(p: Profil) {
    await synchroniser(p.id)
    if (aEnvoyer(p.id).length > 0
      && !window.confirm('Des pointages ne sont pas encore envoyés. Ils partiront à votre prochaine connexion sur ce téléphone. Continuer ?')) return
    try {
      await desactiverPush()
      await api('POST', '/auth/deconnexion')
      oublier()
    } catch {
      window.alert('Déconnexion impossible sans réseau.')
    }
  }

  if (profil === undefined) return null
  if (profil === null) return <Connexion connecte={verifier} />

  const onglet = ONGLETS.find((o) => o.id === ancre) ?? ONGLETS[0]
  return (
    <>
      <header className="entete">
        <div><strong>{profil.prenom} {profil.nom}</strong><br />{profil.site}</div>
        <button type="button" onClick={() => { void deconnecter(profil) }}>Se déconnecter</button>
      </header>
      <main><onglet.Contenu key={profil.id} profil={profil} /></main>
      <nav aria-label="Navigation principale">
        {ONGLETS.map((o) => (
          <a key={o.id} href={`#${o.id}`} aria-current={o === onglet ? 'page' : undefined}>{o.titre}</a>
        ))}
      </nav>
    </>
  )
}
