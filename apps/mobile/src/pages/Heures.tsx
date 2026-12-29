import { useDonnees } from '@alchipass/commun/api.ts'
import { Erreur, Pastille } from '@alchipass/commun/composants.tsx'
import { dateCourte, duree, heure, LIBELLE_POINTAGE } from '@alchipass/commun/format.ts'
import type { Poste } from '@alchipass/commun/types.ts'
import { useSemaine } from '../Semaine.tsx'

export function Heures() {
  const { dates, choix } = useSemaine()
  const postes = useDonnees<Poste[]>(`/pointages/moi?${dates}`)
  const total = postes.donnees?.reduce((somme, p) => somme + p.minutesTravail, 0) ?? 0
  return (
    <>
      <h1>Mes heures</h1>
      {choix}
      <Erreur message={postes.erreur} />
      {postes.donnees && <p>Total de la semaine : <strong>{duree(total)}</strong></p>}
      {postes.donnees?.map((poste) => (
        <section key={`${poste.pointages[0]?.source}-${poste.pointages[0]?.id}`} className="carte">
          <header className="carte-entete">
            <h2>{dateCourte(poste.jour)}</h2>
            {poste.enCours && <Pastille ton="vert">En cours</Pastille>}
            {poste.anomalie && <Pastille ton="rouge">À vérifier avec les RH</Pastille>}
          </header>
          <ul className="liste simple">
            {poste.pointages.map((p) => (
              <li key={`${p.source}-${p.id}`}>
                <span>{LIBELLE_POINTAGE[p.type]}{p.source === 'CORRECTION' && ' (corrigé)'}</span>
                <span>{heure(p.horodatage)}</span>
              </li>
            ))}
          </ul>
          <p>Travail : <strong>{duree(poste.minutesTravail)}</strong>, pause : {duree(poste.minutesPause)}</p>
        </section>
      ))}
      {postes.donnees?.length === 0 && <p className="discret">Aucun pointage cette semaine.</p>}
    </>
  )
}
