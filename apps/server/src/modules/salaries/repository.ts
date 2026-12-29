import type { Db } from '../../core/db.ts'

export type Site = { id: number; nom: string }
export type DonneesSalarie = {
  nom: string
  prenom: string
  fonction: 'OPERATEUR' | 'COLLECTEUR'
  siteId: number
  heuresHebdo: number
  actif: boolean
}
export type Salarie = DonneesSalarie & { id: number }
export type Profil = { id: number; prenom: string; nom: string; site: string }
type LigneSalarie = Omit<Salarie, 'actif'> & { actif: number }

export function creerSalariesRepository(db: Db) {
  const sites = db.prepare<[], Site>('SELECT id, nom FROM sites ORDER BY nom')
  const insererSite = db.prepare('INSERT INTO sites (nom) VALUES (?)')
  const renommerSite = db.prepare('UPDATE sites SET nom = ? WHERE id = ?')
  const salaries = db.prepare<[], LigneSalarie>(`
    SELECT id, nom, prenom, fonction, site_id AS siteId, heures_hebdo AS heuresHebdo, actif
    FROM salaries ORDER BY nom, prenom, id`)
  const profil = db.prepare<[number], Profil>(`
    SELECT s.id, s.prenom, s.nom, si.nom AS site FROM salaries s JOIN sites si ON si.id = s.site_id WHERE s.id = ?`)
  const actif = db.prepare<[number]>('SELECT 1 FROM salaries WHERE id = ? AND actif = 1')
  const inserer = db.prepare(`
    INSERT INTO salaries (nom, prenom, fonction, site_id, heures_hebdo, actif)
    VALUES (@nom, @prenom, @fonction, @siteId, @heuresHebdo, @actif)`)
  const modifier = db.prepare(`
    UPDATE salaries SET nom = @nom, prenom = @prenom, fonction = @fonction, site_id = @siteId,
      heures_hebdo = @heuresHebdo, actif = @actif
    WHERE id = @id`)

  return {
    sites: () => sites.all(),
    insererSite: (nom: string) => Number(insererSite.run(nom).lastInsertRowid),
    renommerSite: (id: number, nom: string) => renommerSite.run(nom, id).changes > 0,
    salaries: (): Salarie[] => salaries.all().map((s) => ({ ...s, actif: s.actif === 1 })),
    profil: (id: number) => profil.get(id),
    estActif: (id: number) => actif.get(id) !== undefined,
    inserer: (s: DonneesSalarie) => Number(inserer.run({ ...s, actif: Number(s.actif) }).lastInsertRowid),
    modifier: (id: number, s: DonneesSalarie) => modifier.run({ ...s, actif: Number(s.actif), id }).changes > 0,
  }
}
