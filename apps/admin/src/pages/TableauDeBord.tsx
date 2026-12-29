import { useDonnees } from '@alchipass/commun/api.ts'
import { Carte, Erreur, Pastille, Tableau } from '@alchipass/commun/composants.tsx'
import { aujourdhui, decrireEcart, heure, LIBELLE_POINTAGE, listerEpi, nommer } from '@alchipass/commun/format.ts'
import type { Ecart, EpiManquant, Presence, Salarie, Secours, Signalement, Site } from '@alchipass/commun/types.ts'

const ETATS = {
  PRESENT: { ton: 'vert', texte: 'Sur site' },
  EN_PAUSE: { ton: 'orange', texte: 'En pause' },
  ABSENT: { ton: 'gris', texte: 'Non pointé' },
} as const
const ACTUALISATION = 30_000

export function TableauDeBord() {
  const jour = `du=${aujourdhui()}&au=${aujourdhui()}`
  const salaries = useDonnees<Salarie[]>('/salaries')
  const sites = useDonnees<Site[]>('/sites')
  const presence = useDonnees<Presence[]>('/pointages/presence', ACTUALISATION)
  const ecarts = useDonnees<Ecart[]>(`/planning/ecarts?${jour}`, ACTUALISATION)
  const manquants = useDonnees<EpiManquant[]>(`/pointages/epi-manquants?${jour}`, ACTUALISATION)
  const signalements = useDonnees<Signalement[]>('/signalements', ACTUALISATION)

  const secours = useDonnees<Secours[]>('/secours', ACTUALISATION)

  const nom = nommer(salaries.donnees)
  const compter = (etat: Presence['etat']) => presence.donnees?.filter((p) => p.etat === etat).length ?? '–'
  const nomSite = (salarieId: number) => {
    const siteId = salaries.donnees?.find((s) => s.id === salarieId)?.siteId
    return sites.donnees?.find((s) => s.id === siteId)?.nom ?? ''
  }

  return (
    <>
      <dl className="chiffres">
        <div><dt>Sur site</dt><dd>{compter('PRESENT')}</dd></div>
        <div><dt>En pause</dt><dd>{compter('EN_PAUSE')}</dd></div>
        <div><dt>Écarts du jour</dt><dd>{ecarts.donnees?.length ?? '–'}</dd></div>
        <div><dt>Signalements en cours</dt><dd>{signalements.donnees?.length ?? '–'}</dd></div>
        {!!secours.donnees?.length && (
          <div><dt><a href="#pointages">Pointages à vérifier</a></dt><dd>{secours.donnees.length}</dd></div>
        )}
      </dl>
      <Erreur message={presence.erreur ?? ecarts.erreur ?? manquants.erreur ?? salaries.erreur} />
      <div className="colonnes">
        <Carte titre="Présence">
          <Tableau colonnes={['Salarié', 'Site', 'État']} vide="Aucun salarié actif."
            lignes={presence.donnees?.map(({ salarieId, etat }) => (
              <tr key={salarieId}>
                <td>{nom(salarieId)}</td>
                <td>{nomSite(salarieId)}</td>
                <td><Pastille ton={ETATS[etat].ton}>{ETATS[etat].texte}</Pastille></td>
              </tr>
            ))} />
        </Carte>
        <div>
          <Carte titre="Écarts avec le planning">
            <Tableau colonnes={['Salarié', 'Écart']} vide="Tout est conforme au planning."
              lignes={ecarts.donnees?.map((e) => (
                <tr key={`${e.salarieId}-${e.type}`}><td>{nom(e.salarieId)}</td><td>{decrireEcart(e)}</td></tr>
              ))} />
          </Carte>
          <Carte titre="EPI manquants aujourd’hui">
            <Tableau colonnes={['Salarié', 'Moment', 'Manquant']} vide="Aucun équipement manquant."
              lignes={manquants.donnees?.map((m) => (
                <tr key={m.pointageId}>
                  <td>{nom(m.salarieId)}</td>
                  <td>{LIBELLE_POINTAGE[m.type]}, {heure(m.horodatage)}</td>
                  <td>{listerEpi(m.epi, false)}</td>
                </tr>
              ))} />
          </Carte>
        </div>
      </div>
    </>
  )
}
