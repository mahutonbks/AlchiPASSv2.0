export type Compte = { id: number; identifiant: string; role: 'ADMIN' | 'RH'; actif: boolean }
export type Site = { id: number; nom: string }
export type Borne = { id: number; nom: string; siteId: number; active: boolean }
export type Badge = { id: number; uid: string; accesId: number }
export type Salarie = {
  id: number
  nom: string
  prenom: string
  fonction: 'OPERATEUR' | 'COLLECTEUR'
  siteId: number
  heuresHebdo: number
  actif: boolean
}
export type Epi = { gilet: boolean; bottes: boolean; casque: boolean }
export type TypePointage = 'ARRIVEE' | 'DEBUT_PAUSE' | 'FIN_PAUSE' | 'DEPART'
export type Pointage = {
  source: 'POINTAGE' | 'CORRECTION'
  id: number
  type: TypePointage
  horodatage: string
  epi: Epi | null
  horsLigne: boolean
}
export type Poste = {
  jour: string
  minutesTravail: number
  minutesPause: number
  enCours: boolean
  anomalie: boolean
  pointages: Pointage[]
}
export type Correction = {
  id: number
  annulePointageId: number | null
  annuleCorrectionId: number | null
  type: TypePointage | null
  horodatage: string | null
  motif: string
  auteurId: number
  creeLe: string
}
export type Presence = { salarieId: number; etat: 'ABSENT' | 'PRESENT' | 'EN_PAUSE' }
export type Ecart = {
  salarieId: number
  jour: string
  type: 'RETARD' | 'DEPART_ANTICIPE' | 'ABSENT' | 'HORS_PLANNING' | 'POINTAGE_INCOHERENT'
  minutes: number | null
}
export type EpiManquant = {
  pointageId: number
  salarieId: number
  borneId: number | null
  type: TypePointage
  horodatage: string
  epi: Epi
  annule: boolean
}
export type Nature = 'TRAVAIL' | 'CONGE' | 'ABSENCE'
export type JourPlanning = {
  salarieId: number
  jour: string
  nature: Nature
  debut: string | null
  fin: string | null
}
export type Pause = { id: number; libelle: string; debut: string; fin: string }
export type Casque = { id: number; numero: string; uid: string; etat: 'ACTIF' | 'DEFECTUEUX' | 'INACTIF' }
export type Attribution = { id: number; jour: string; casqueId: number; salarieId: number }
export type Signalement = {
  id: number
  salarieId: number
  equipements: Epi
  details: string
  creeLe: string
  traiteLe: string | null
}
export type Avis = { id: number; salarieId: number; jour: string; note: number; commentaire: string }
export type Secours = {
  id: number
  borne: string
  uid: string
  salarieId: number | null
  type: TypePointage
  horodatage: string
  /** Motif si le pointage n'a pas pu être créé. */
  refus: string | null
}
