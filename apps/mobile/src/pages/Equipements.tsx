import { api, useDonnees } from '@alchipass/commun/api.ts'
import { Carte, Champ, Erreur, Formulaire, Pastille } from '@alchipass/commun/composants.tsx'
import { EQUIPEMENTS, instant, listerEpi } from '@alchipass/commun/format.ts'
import type { Signalement } from '@alchipass/commun/types.ts'

export function Equipements() {
  const signalements = useDonnees<Signalement[]>('/signalements/moi')
  return (
    <>
      <h1>Mes équipements</h1>
      <Carte titre="Demander un remplacement">
        <Formulaire bouton="Envoyer la demande" envoyer={async (d) => {
          const equipements = Object.fromEntries(EQUIPEMENTS.map(([cle]) => [cle, d.has(cle)]))
          if (!Object.values(equipements).includes(true)) throw new Error('Choisissez au moins un équipement')
          await api('POST', '/signalements/moi', { equipements, details: d.get('details') })
          signalements.recharger()
        }}>
          {EQUIPEMENTS.map(([cle, texte]) => (
            <label key={cle} className="case grande"><input type="checkbox" name={cle} /> {texte}</label>
          ))}
          <Champ libelle="Détails (facultatif)"><textarea name="details" maxLength={500} /></Champ>
        </Formulaire>
      </Carte>
      <Carte titre="Mes demandes">
        <Erreur message={signalements.erreur} />
        {signalements.donnees?.length === 0 && <p className="discret">Aucune demande.</p>}
        <ul className="liste simple">
          {signalements.donnees?.map((s) => (
            <li key={s.id}>
              <span>{listerEpi(s.equipements, true)}<br /><small>{instant(s.creeLe)}</small></span>
              <Pastille ton={s.traiteLe ? 'vert' : 'orange'}>{s.traiteLe ? 'Traitée' : 'En cours'}</Pastille>
            </li>
          ))}
        </ul>
      </Carte>
    </>
  )
}
