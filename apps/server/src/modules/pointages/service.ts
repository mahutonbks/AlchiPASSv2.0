import { ajouterJours, debutJourParis } from '../../core/dates.ts'
import { traduireContrainte, type Db } from '../../core/db.ts'
import { ErreurHttp } from '../../core/erreurs.ts'
import type { Periode } from '../../core/periode.ts'
import {
  DUREE_MAX_POSTE, resumerPostes, typesPossibles, type Epi, type PointageEffectif, type TypePointage,
} from './postes.ts'
import { creerPointagesRepository, DELAI_HORS_LIGNE } from './repository.ts'

export type Etat = 'ABSENT' | 'PRESENT' | 'EN_PAUSE'
/** Envoi rejouable depuis un appareil, éventuellement longtemps après l'appui sur le bouton. */
export type Envoi = { cle: string; ilYaMs: number }
export type DemandePointage =
  | { type: 'ARRIVEE' | 'FIN_PAUSE'; epi: Epi }
  | { type: 'DEBUT_PAUSE' | 'DEPART' }
export type DemandeCorrection = {
  salarieId: number
  motif: string
  annule?: { source: PointageEffectif['source']; id: number } | undefined
  ajout?: { type: TypePointage; horodatage: number } | undefined
}

export type PointagesService = ReturnType<typeof creerPointagesService>

/** Sur une borne, la fonction du salarié ne compte pas. */
export type Pointeur = { salarieId: number; siteId: number } & (
  | { borneId: number }
  | { borneId: null; fonction: 'OPERATEUR' | 'COLLECTEUR' }
)

/** À distance : début et fin de pause des collecteurs, rien d'autre. */
function autorise(salarie: Pointeur, type: TypePointage): boolean {
  if (salarie.borneId !== null) return true
  return salarie.fonction === 'COLLECTEUR' && (type === 'DEBUT_PAUSE' || type === 'FIN_PAUSE')
}

export function creerPointagesService(db: Db, horloge: () => number = Date.now) {
  const repo = creerPointagesRepository(db)

  function suivants(salarieId: number, maintenant: number): readonly TypePointage[] {
    return typesPossibles(repo.effectifs(salarieId, maintenant - DUREE_MAX_POSTE, maintenant + 1), maintenant)
  }

  function etat(salarieId: number, instant = horloge()): Etat {
    const types = suivants(salarieId, instant)
    if (types.includes('ARRIVEE')) return 'ABSENT'
    return types.includes('FIN_PAUSE') ? 'EN_PAUSE' : 'PRESENT'
  }

  return {
    etat,
    /** Jour du dernier poste, s'il s'est terminé il y a moins de 24 h. */
    jourTermine(salarieId: number): string | undefined {
      const maintenant = horloge()
      const poste = resumerPostes(
        repo.effectifs(salarieId, maintenant - 24 * 3_600_000 - DUREE_MAX_POSTE, maintenant + 1), maintenant,
      ).at(-1)
      const dernier = poste?.pointages.at(-1)
      const termine = dernier?.type === 'DEPART' && maintenant - Date.parse(dernier.horodatage) < 24 * 3_600_000
      return termine ? poste?.jour : undefined
    },

    possibles: (salarie: Pointeur): TypePointage[] =>
      suivants(salarie.salarieId, horloge()).filter((type) => autorise(salarie, type)),

    posteOuvert: (salarieId: number, instant?: number): boolean => etat(salarieId, instant) !== 'ABSENT',

    pointer: db.transaction((salarie: Pointeur, demande: DemandePointage, envoi?: Envoi) => {
      const { type } = demande
      const deja = envoi && repo.parCle(envoi.cle)
      if (deja) {
        if (deja.salarieId !== salarie.salarieId) throw new ErreurHttp(409, 'Envoi déjà utilisé')
        return { id: deja.id, type: deja.type, horodatage: new Date(deja.horodatage).toISOString() }
      }
      if (!autorise(salarie, type)) throw new ErreurHttp(403, 'Ce pointage se fait sur une borne')
      const recuLe = horloge()
      const horodatage = envoi && envoi.ilYaMs >= DELAI_HORS_LIGNE ? recuLe - envoi.ilYaMs : recuLe
      const plusRecents = repo.effectifs(salarie.salarieId, horodatage + 1, recuLe + 1)
      if (plusRecents.length > 0 || !suivants(salarie.salarieId, horodatage).includes(type)) {
        throw new ErreurHttp(409, 'Ce pointage ne suit pas le précédent')
      }
      const { salarieId, siteId, borneId } = salarie
      const id = repo.inserer({
        salarieId, siteId, borneId, type, horodatage, epi: 'epi' in demande ? demande.epi : null,
        envoi: envoi ? { cle: envoi.cle, recuLe } : null,
      })
      return { id, type, horodatage: new Date(horodatage).toISOString() }
    }),

    postes(salarieId: number, { du, au }: Periode) {
      // Marge de chaque côté : un poste peut déborder de la période.
      const debut = debutJourParis(du) - DUREE_MAX_POSTE
      const fin = debutJourParis(ajouterJours(au, 1)) + DUREE_MAX_POSTE
      return resumerPostes(repo.effectifs(salarieId, debut, fin), horloge())
        .filter((p) => p.jour >= du && p.jour <= au)
    },

    /** Contrôles incomplets de tous les salariés, y compris sur un pointage annulé depuis. */
    epiManquants: ({ du, au }: Periode) =>
      repo.epiManquants(debutJourParis(du), debutJourParis(ajouterJours(au, 1)))
        .map((c) => ({ ...c, horodatage: new Date(c.horodatage).toISOString() })),

    corriger: db.transaction((demande: DemandeCorrection, auteurId: number): number => {
      const { salarieId, motif, annule, ajout } = demande
      const creeLe = horloge()
      if (ajout && ajout.horodatage > creeLe) throw new ErreurHttp(400, 'Un pointage ne peut pas être dans le futur')
      if (annule && !repo.existe(annule.source, annule.id, salarieId)) {
        throw new ErreurHttp(404, 'Pointage introuvable ou déjà annulé')
      }
      try {
        return repo.insererCorrection({
          salarieId,
          annulePointageId: annule?.source === 'POINTAGE' ? annule.id : null,
          annuleCorrectionId: annule?.source === 'CORRECTION' ? annule.id : null,
          type: ajout?.type ?? null,
          horodatage: ajout?.horodatage ?? null,
          motif,
          auteurId,
          creeLe,
        })
      } catch (err) {
        return traduireContrainte(err, 'Pointage déjà annulé', 'Salarié introuvable')
      }
    }),

    /** Corrections saisies pendant la période. */
    corrections: (salarieId: number, { du, au }: Periode) =>
      repo.corrections(salarieId, debutJourParis(du), debutJourParis(ajouterJours(au, 1))).map((c) => ({
        ...c,
        horodatage: c.horodatage === null ? null : new Date(c.horodatage).toISOString(),
        creeLe: new Date(c.creeLe).toISOString(),
      })),
  }
}
