import { randomInt } from 'node:crypto'
import { traduireContrainte, type Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import { empreinte, genererJeton, hacherSecret, verifierSecret } from '../../core/secrets.ts'
import { creerAuthRepository, type Acces, type Fonction, type RoleCompte } from './repository.ts'

const MINUTE = 60_000
const HEURE = 60 * MINUTE
const ECHECS_MAX = 5
const DUREE_BLOCAGE = 15 * MINUTE
const DUREE_SESSION = {
  compte: 12 * HEURE,
  mobile: 7 * 24 * HEURE,
  borne: 5 * MINUTE, // appareil partagé
}

export type ActeurCompte = { role: RoleCompte; accesId: number; borneId: number | null }
export type ActeurSalarie = {
  role: 'SALARIE'
  accesId: number
  salarieId: number
  fonction: Fonction
  /** Site de la borne utilisée, sinon site habituel du salarié. */
  siteId: number
  borneId: number | null
}
export type Acteur =
  | ActeurCompte
  | ActeurSalarie
  | { role: 'BORNE'; borneId: number; siteId: number }
export type Role = Acteur['role']
export type NouvelleSession = { jeton: string; dureeMs: number }

export type AuthService = ReturnType<typeof creerAuthService>

// Vérifié quand l'accès n'existe pas, pour que le temps de réponse ne le révèle pas.
const LEURRE = await hacherSecret(genererJeton())

export function creerAuthService(db: Db) {
  const repo = creerAuthRepository(db)

  async function verifierAcces(acces: Acces | undefined, secret: string): Promise<Acces> {
    // Même réponse dans tous les cas : ne révèle ni l'existence ni le blocage d'un compte.
    const refus = new ErreurHttp(401, 'Identifiants incorrects ou compte temporairement bloqué')
    const maintenant = Date.now()
    if (!acces?.actif || acces.bloque_jusqua > maintenant) {
      await verifierSecret(secret, LEURRE)
      throw refus
    }
    // L'échec est compté avant la vérification, sinon des essais simultanés
    // passeraient tous sous la limite.
    const echecs = (acces.bloque_jusqua > 0 ? 0 : acces.echecs) + 1
    repo.majTentatives(acces.id, echecs, echecs >= ECHECS_MAX ? maintenant + DUREE_BLOCAGE : 0)
    if (!(await verifierSecret(secret, acces.secret_hash))) throw refus
    repo.majTentatives(acces.id, 0, 0)
    return acces
  }

  function ouvrirSession(accesId: number, dureeMs: number, borneId: number | null = null): NouvelleSession {
    const jeton = genererJeton()
    const maintenant = Date.now()
    repo.creerSession(empreinte(jeton), accesId, borneId, maintenant, maintenant + dureeMs)
    return { jeton, dureeMs }
  }

  function ouvrirSessionCompte(accesId: number, borneId: number | null): NouvelleSession {
    return ouvrirSession(accesId, borneId === null ? DUREE_SESSION.compte : DUREE_SESSION.borne, borneId)
  }

  return {
    async connecterCompte(identifiant: string, motDePasse: string, borneId: number | null = null): Promise<NouvelleSession> {
      const acces = await verifierAcces(repo.accesParIdentifiant(identifiant), motDePasse)
      return ouvrirSessionCompte(acces.id, borneId)
    },

    /** Hors d'une borne, seuls les collecteurs peuvent se connecter. */
    async connecterSalarie(salarieId: number, pin: string, borneId: number | null): Promise<NouvelleSession> {
      const trouve = repo.accesParSalarie(salarieId)
      const autorise = borneId !== null || trouve?.fonction === 'COLLECTEUR'
      const acces = await verifierAcces(autorise ? trouve : undefined, pin)
      return ouvrirSession(acces.id, borneId === null ? DUREE_SESSION.mobile : DUREE_SESSION.borne, borneId)
    },

    deconnecter(jeton: string): void {
      repo.supprimerSession(empreinte(jeton))
    },

    acteurParSession(jeton: string): Acteur | undefined {
      const s = repo.sessionValide(empreinte(jeton), Date.now())
      if (!s) return undefined
      if (s.role !== 'SALARIE') return { role: s.role, accesId: s.acces_id, borneId: s.borne_id }
      return {
        role: 'SALARIE',
        accesId: s.acces_id,
        salarieId: s.salarie_id,
        fonction: s.fonction,
        siteId: s.site_id,
        borneId: s.borne_id,
      }
    },

    acteurParJetonBorne(jeton: string): Acteur | undefined {
      const borne = repo.borneParJeton(empreinte(jeton))
      return borne && { role: 'BORNE', borneId: borne.id, siteId: borne.site_id }
    },

    async changerMotDePasse(compte: ActeurCompte, ancien: string, nouveau: string): Promise<NouvelleSession> {
      const { accesId, borneId } = compte
      await verifierAcces(repo.accesParId(accesId), ancien)
      repo.majSecret(accesId, await hacherSecret(nouveau))
      return ouvrirSessionCompte(accesId, borneId)
    },

    comptes: () => repo.comptes().map((c) => ({ ...c, actif: c.actif === 1 })),

    async creerCompte(role: RoleCompte, identifiant: string): Promise<{ id: number; motDePasse: string }> {
      const motDePasse = genererJeton(15)
      const hash = await hacherSecret(motDePasse)
      try {
        return { id: repo.insererCompte(role, identifiant, hash), motDePasse }
      } catch (err) {
        return traduireContrainte(err, 'Identifiant déjà utilisé', 'Introuvable')
      }
    },

    /** Réservé à la ligne de commande : crée l'administrateur ou lui redonne un mot de passe. */
    async creerOuReinitialiserAdmin(identifiant: string): Promise<string> {
      const acces = repo.accesParIdentifiant(identifiant)
      if (!acces) return (await this.creerCompte('ADMIN', identifiant)).motDePasse
      if (acces.role !== 'ADMIN') throw new Error(`« ${identifiant} » existe déjà et n'est pas administrateur`)
      const motDePasse = genererJeton(15)
      repo.majSecret(acces.id, await hacherSecret(motDePasse))
      return motDePasse
    },

    /** Interdire de se désactiver soi-même garantit qu'il reste un administrateur. */
    desactiverCompte(id: number, parAccesId: number): void {
      if (id === parAccesId) throw new ErreurHttp(409, 'Impossible de désactiver son propre compte')
      if (!repo.desactiverCompte(id)) throw new ErreurHttp(404, 'Compte introuvable')
    },

    /** Le PIN est tiré au sort : pas de 123456 ni de date de naissance. */
    async attribuerPin(salarieId: number): Promise<string> {
      const pin = String(randomInt(1_000_000)).padStart(6, '0')
      const hash = await hacherSecret(pin)
      try {
        repo.definirPin(salarieId, hash)
      } catch (err) {
        traduireContrainte(err, 'PIN déjà attribué', 'Salarié introuvable')
      }
      return pin
    },

    listerBornes: () =>
      repo.listerBornes().map((b) => ({ id: b.id, nom: b.nom, siteId: b.site_id, active: b.active === 1 })),

    creerBorne(nom: string, siteId: number): { id: number; jeton: string } {
      const jeton = genererJeton()
      try {
        return { id: repo.insererBorne(nom, siteId, empreinte(jeton)), jeton }
      } catch (err) {
        return traduireContrainte(err, 'Nom de borne déjà utilisé', 'Site introuvable')
      }
    },

    revoquerBorne(id: number): void {
      if (!repo.revoquerBorne(id)) throw new ErreurHttp(404, 'Borne introuvable')
    },
  }
}
