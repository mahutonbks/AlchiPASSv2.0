import { useEffect, useState, type ComponentType } from 'react'
import { api, SESSION_EXPIREE } from '@alchipass/commun/api.ts'
import { Casques } from './pages/Casques.tsx'
import { Configuration } from './pages/Configuration.tsx'
import { Connexion } from './pages/Connexion.tsx'
import { EpiEtAvis } from './pages/EpiEtAvis.tsx'
import { MonCompte } from './pages/MonCompte.tsx'
import { Planning } from './pages/Planning.tsx'
import { Pointages } from './pages/Pointages.tsx'
import { Salaries } from './pages/Salaries.tsx'
import { TableauDeBord } from './pages/TableauDeBord.tsx'

type Page = { id: string; titre: string; Contenu: ComponentType; admin?: boolean }

const PAGES: [Page, ...Page[]] = [
  { id: 'accueil', titre: 'Tableau de bord', Contenu: TableauDeBord },
  { id: 'pointages', titre: 'Pointages', Contenu: Pointages },
  { id: 'planning', titre: 'Planning', Contenu: Planning },
  { id: 'salaries', titre: 'Salariés', Contenu: Salaries },
  { id: 'casques', titre: 'Casques', Contenu: Casques },
  { id: 'epi-avis', titre: 'EPI et avis', Contenu: EpiEtAvis },
  { id: 'configuration', titre: 'Configuration', Contenu: Configuration, admin: true },
  { id: 'compte', titre: 'Mon compte', Contenu: MonCompte },
]

const DEPUIS_BORNE = 'alchipass.depuis-borne'

const lireAncre = () => window.location.hash.slice(1)

export function App() {
  /** undefined : vérification en cours, null : non connecté. */
  const [role, setRole] = useState<string | null>()
  const [ancre, setAncre] = useState(lireAncre)

  async function verifier() {
    try {
      const moi = await api<{ role: string }>('GET', '/auth/moi')
      setRole(moi.role === 'ADMIN' || moi.role === 'RH' ? moi.role : null)
    } catch {
      setRole(null)
    }
  }

  useEffect(() => {
    void verifier()
    const surAncre = () => setAncre(lireAncre())
    const surExpiration = () => setRole(null)
    window.addEventListener('hashchange', surAncre)
    window.addEventListener(SESSION_EXPIREE, surExpiration)
    return () => {
      window.removeEventListener('hashchange', surAncre)
      window.removeEventListener(SESSION_EXPIREE, surExpiration)
    }
  }, [])

  if (role === undefined) return null
  // Ouverte depuis une borne : lui rendre l'écran dès la fin de la session.
  if (role === null && sessionStorage.getItem(DEPUIS_BORNE)) {
    sessionStorage.removeItem(DEPUIS_BORNE)
    window.location.replace('/kiosque/')
    return null
  }
  if (role === null) return <Connexion connecte={verifier} />

  const pages = PAGES.filter((p) => !p.admin || role === 'ADMIN')
  const page = pages.find((p) => p.id === ancre) ?? PAGES[0]
  return (
    <div className="application">
      <nav aria-label="Navigation principale">
        <img src="/admin/logo.png" alt="AlchiPASS" />
        {pages.map((p) => (
          <a key={p.id} href={`#${p.id}`} aria-current={p === page ? 'page' : undefined}>{p.titre}</a>
        ))}
        <button type="button" onClick={() => { void api('POST', '/auth/deconnexion').finally(() => setRole(null)) }}>
          Se déconnecter
        </button>
      </nav>
      <main>
        <h1>{page.titre}</h1>
        <page.Contenu />
      </main>
    </div>
  )
}
