// Données de simulation : sites réels, salariés fictifs. Réservé au développement.
import { lireConfig } from './core/config.ts'
import { ajouterJours, instantParis, jourParis } from './core/dates.ts'
import { migrer, ouvrirDb } from './core/db.ts'
import type { ActeurSalarie } from './modules/auth/service.ts'
import { creerServices } from './services.ts'

const SITES = ['La Farlède', 'Cuers', 'Puget-sur-Argens'] as const
const SALARIES = [
  { prenom: 'Karim', nom: 'Benali', fonction: 'COLLECTEUR', site: 'La Farlède', heuresHebdo: 35 },
  { prenom: 'Sophie', nom: 'Martin', fonction: 'OPERATEUR', site: 'La Farlède', heuresHebdo: 35 },
  { prenom: 'Mehdi', nom: 'Roux', fonction: 'OPERATEUR', site: 'La Farlède', heuresHebdo: 28 },
  { prenom: 'Inès', nom: 'Garcia', fonction: 'COLLECTEUR', site: 'Cuers', heuresHebdo: 35 },
  { prenom: 'Lucas', nom: 'Petit', fonction: 'OPERATEUR', site: 'Cuers', heuresHebdo: 35 },
  { prenom: 'Fatou', nom: 'Diallo', fonction: 'OPERATEUR', site: 'Puget-sur-Argens', heuresHebdo: 35 },
  { prenom: 'Thomas', nom: 'Lefèvre', fonction: 'OPERATEUR', site: 'Puget-sur-Argens', heuresHebdo: 21 },
  { prenom: 'Léa', nom: 'Moreau', fonction: 'COLLECTEUR', site: 'Cuers', heuresHebdo: 35 },
] as const
const POSTE = { nature: 'TRAVAIL', debut: '07:00', fin: '14:30' } as const // 7 h et 30 min de pause

const db = ouvrirDb(lireConfig(process.env).DB_PATH)
migrer(db)

let maintenant = Date.now()
const s = creerServices(db, () => maintenant)
if (s.salaries.salaries().length > 0) {
  console.error('La base contient déjà des salariés : rien n’a été ajouté.')
  process.exit(1)
}

const ajoutes = db.transaction(() => {
  const existants = new Map(s.salaries.sites().map((site) => [site.nom, site.id]))
  const sites = new Map(SITES.map((nom) => [nom, existants.get(nom) ?? s.salaries.creerSite(nom).id]))
  const bornes = new Map([...sites].map(([nom, id]) => [id, s.auth.creerBorne(`Simulation ${nom} ${maintenant}`, id).id]))
  const aujourdhui = jourParis(maintenant)
  const lundi = ajouterJours(aujourdhui, -((new Date(`${aujourdhui}T00:00:00Z`).getUTCDay() + 6) % 7))

  const salaries = SALARIES.map(({ site, ...donnees }, i) => {
    const siteId = sites.get(site)!
    const { id } = s.salaries.creer({ ...donnees, siteId, actif: true })
    const casque = s.casques.creer({
      numero: `C-${String(i + 1).padStart(3, '0')}`, uid: `0000000${i + 1}`, etat: 'ACTIF',
    })
    s.casques.attribuer(casque.id, id)

    const jours = donnees.heuresHebdo / 7
    const semaine = Array.from({ length: 7 }, (_, j) => (j < jours ? POSTE : null))
    for (const decalage of [-7, 0, 7]) s.planning.definirSemaine(id, ajouterJours(lundi, decalage), semaine)

    const acteur: ActeurSalarie = {
      role: 'SALARIE', accesId: 0, salarieId: id, fonction: donnees.fonction, siteId, borneId: bornes.get(siteId)!,
    }
    for (let n = 0; ajouterJours(lundi, n - 7) < aujourdhui; n++) {
      if (n % 7 >= jours) continue
      const jour = ajouterJours(lundi, n - 7)
      // Décalages variés mais reproductibles : quelques retards et un casque oublié.
      const a = (heure: string, minutes: number) => { maintenant = instantParis(jour, heure) + minutes * 60_000 }
      const epi = { gilet: true, bottes: true, casque: (i + n) % 9 !== 4 }
      a('07:00', (i * 5 + n * 3) % 11 - 4); s.pointages.pointer(acteur, { type: 'ARRIVEE', epi })
      a('11:00', i + n); s.pointages.pointer(acteur, { type: 'DEBUT_PAUSE' })
      a('11:30', i + n); s.pointages.pointer(acteur, { type: 'FIN_PAUSE', epi: { ...epi, casque: true } })
      a('14:30', (i + n) % 6); s.pointages.pointer(acteur, { type: 'DEPART' })
      if ((i + n) % 3 === 0) s.avis.donner(id, 3 + (i + n) % 3, '')
    }
    maintenant = Date.now()
    return { ...donnees, id, site }
  })
  for (const borneId of bornes.values()) s.auth.revoquerBorne(borneId) // leurs jetons n'ont été montrés à personne
  return salaries
})()

const lignes = []
for (const { id, prenom, nom, fonction, site } of ajoutes) {
  lignes.push({ numero: id, nom: `${prenom} ${nom}`, fonction, site, pin: await s.auth.attribuerPin(id) })
}
console.table(lignes)
db.close()
