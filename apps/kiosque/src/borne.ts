import { api } from '@alchipass/commun/api.ts'

export type Identite =
  | { type: 'SALARIE'; salarieId: number; prenom: string; nom: string }
  | { type: 'COMPTE'; identifiant: string; role: 'ADMIN' | 'RH' }

const CLE = 'alchipass.borne'

export const lireJeton = () => localStorage.getItem(CLE)
export const retenirJeton = (jeton: string) => localStorage.setItem(CLE, jeton)

const appeler = <T = void>(methode: 'GET' | 'POST', chemin: string, corps?: unknown, jeton = lireJeton()) =>
  api<T>(methode, chemin, corps, { Authorization: `Bearer ${jeton}` })

/** Le jeton prouve que la demande vient de la borne ; la suite utilise la session du salarié. */
export const verifierBorne = (jeton?: string) => appeler('GET', '/auth/moi', undefined, jeton)
export const identifier = (uid: string) => appeler<Identite>('POST', '/casques/identifier', { uid })
export const connecterSalarie = (salarieId: number, pin: string) => appeler('POST', '/auth/pin', { salarieId, pin })
export const connecterCompte = (identifiant: string, motDePasse: string) =>
  appeler('POST', '/auth/connexion', { identifiant, motDePasse })
export const envoyerSecours = (pointage: unknown) => appeler('POST', '/secours', pointage)
