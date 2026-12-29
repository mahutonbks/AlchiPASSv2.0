import { useState } from 'react'
import { ajouterJours, aujourdhui, dateCourte, lundiDe } from '@alchipass/commun/format.ts'

export function useSemaine() {
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()))
  const dimanche = ajouterJours(lundi, 6)
  const choix = (
    <div className="semaine">
      <button aria-label="Semaine précédente" onClick={() => setLundi(ajouterJours(lundi, -7))}>←</button>
      <strong>{dateCourte(lundi)} – {dateCourte(dimanche)}</strong>
      <button aria-label="Semaine suivante" onClick={() => setLundi(ajouterJours(lundi, 7))}>→</button>
    </div>
  )
  return { lundi, dates: `du=${lundi}&au=${dimanche}`, choix }
}
