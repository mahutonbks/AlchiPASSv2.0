import { useDonnees } from '@alchipass/commun/api.ts'
import { Erreur } from '@alchipass/commun/composants.tsx'
import { ajouterJours, aujourdhui, dateCourte } from '@alchipass/commun/format.ts'
import type { JourPlanning } from '@alchipass/commun/types.ts'
import { useSemaine } from '../Semaine.tsx'

const AUTRES = { CONGE: 'Congé', ABSENCE: 'Absence' }

export function Planning() {
  const { lundi, dates, choix } = useSemaine()
  const planning = useDonnees<JourPlanning[]>(`/planning/moi?${dates}`)
  return (
    <>
      <h1>Mon planning</h1>
      {choix}
      <Erreur message={planning.erreur} />
      {planning.donnees && (
        <ul className="liste">
          {Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i)).map((jour) => {
            const prevu = planning.donnees?.find((p) => p.jour === jour)
            return (
              <li key={jour} aria-current={jour === aujourdhui() ? 'date' : undefined}>
                <span>{dateCourte(jour)}</span>
                <span>{!prevu ? '–' : prevu.nature === 'TRAVAIL' ? `${prevu.debut} – ${prevu.fin}` : AUTRES[prevu.nature]}</span>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
