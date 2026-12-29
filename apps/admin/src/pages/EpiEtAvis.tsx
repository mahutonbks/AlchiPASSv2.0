import { useState } from 'react'
import { api, useDonnees } from '@alchipass/commun/api.ts'
import { Carte, Champ, ChoixPeriode, Dialogue, Erreur, Formulaire, Pastille, Tableau, useAction } from '@alchipass/commun/composants.tsx'
import { ajouterJours, aujourdhui, dateCourte, EQUIPEMENTS, instant, LIBELLE_POINTAGE, listerEpi, nommer } from '@alchipass/commun/format.ts'
import type { Avis, EpiManquant, Salarie, Signalement } from '@alchipass/commun/types.ts'

export function EpiEtAvis() {
  const salaries = useDonnees<Salarie[]>('/salaries')
  const [periode, setPeriode] = useState(() => ({ du: ajouterJours(aujourdhui(), -6), au: aujourdhui() }))
  const dates = `du=${periode.du}&au=${periode.au}`
  const manquants = useDonnees<EpiManquant[]>(`/pointages/epi-manquants?${dates}`)
  const avis = useDonnees<Avis[]>(`/avis?${dates}`)
  const nom = nommer(salaries.donnees)
  const moyenne = avis.donnees?.length
    ? (avis.donnees.reduce((s, a) => s + a.note, 0) / avis.donnees.length).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
    : undefined

  return (
    <>
      <Signalements salaries={salaries.donnees} />
      <div className="filtres"><ChoixPeriode periode={periode} changer={setPeriode} /></div>
      <Carte titre="EPI manquants au pointage">
        <Erreur message={manquants.erreur} />
        <Tableau colonnes={['Date', 'Salarié', 'Moment', 'Manquant', 'Déclaré']} vide="Aucun équipement manquant."
          lignes={manquants.donnees?.map((m) => (
            <tr key={m.pointageId}>
              <td>{instant(m.horodatage)}</td>
              <td>{nom(m.salarieId)}</td>
              <td>{LIBELLE_POINTAGE[m.type]}{m.annule && <Pastille ton="gris">pointage annulé</Pastille>}</td>
              <td>{listerEpi(m.epi, false)}</td>
              <td>{m.borneId === null ? 'Sur téléphone' : 'Sur borne'}</td>
            </tr>
          ))} />
      </Carte>
      <Carte titre={moyenne ? `Avis de fin de journée – moyenne ${moyenne} / 5` : 'Avis de fin de journée'}>
        <Erreur message={avis.erreur} />
        <Tableau colonnes={['Jour', 'Salarié', 'Note', 'Commentaire']} vide="Aucun avis sur cette période."
          lignes={avis.donnees?.map((a) => (
            <tr key={a.id}>
              <td>{dateCourte(a.jour)}</td><td>{nom(a.salarieId)}</td><td>{a.note} / 5</td><td>{a.commentaire}</td>
            </tr>
          ))} />
      </Carte>
    </>
  )
}

function Signalements({ salaries }: { salaries: Salarie[] | undefined }) {
  const [etat, setEtat] = useState('EN_COURS')
  const [ajout, setAjout] = useState(false)
  const signalements = useDonnees<Signalement[]>(`/signalements?etat=${etat}`)
  const { erreur, enCours, executer } = useAction()
  const nom = nommer(salaries)

  return (
    <Carte titre="Équipements à remplacer" actions={
      <>
        <select aria-label="Filtrer les signalements" value={etat} onChange={(e) => setEtat(e.target.value)}>
          <option value="EN_COURS">En cours</option>
          <option value="TRAITE">Traités</option>
        </select>
        <button className="principal" onClick={() => setAjout(true)}>Signaler</button>
      </>
    }>
      <Erreur message={erreur ?? signalements.erreur} />
      <Tableau colonnes={['Date', 'Salarié', 'Équipements', 'Détails', '']} vide="Aucun signalement."
        lignes={signalements.donnees?.map((s) => (
          <tr key={s.id}>
            <td>{instant(s.creeLe)}</td>
            <td>{nom(s.salarieId)}</td>
            <td>{listerEpi(s.equipements, true)}</td>
            <td>{s.details}</td>
            <td>
              {s.traiteLe ? `Traité le ${instant(s.traiteLe)}` : (
                <button disabled={enCours} onClick={() => {
                  void executer(async () => {
                    await api('POST', `/signalements/${s.id}/traiter`)
                    signalements.recharger()
                  })
                }}>Marquer traité</button>
              )}
            </td>
          </tr>
        ))} />
      {ajout && (
        <Dialogue titre="Signaler un équipement" fermer={() => setAjout(false)}>
          <Formulaire bouton="Enregistrer" envoyer={async (d) => {
            const equipements = Object.fromEntries(EQUIPEMENTS.map(([cle]) => [cle, d.has(cle)]))
            if (!Object.values(equipements).includes(true)) throw new Error('Choisissez au moins un équipement')
            await api('POST', '/signalements', {
              salarieId: Number(d.get('salarieId')), equipements, details: d.get('details'),
            })
            setAjout(false)
            signalements.recharger()
          }}>
            <Champ libelle="Salarié">
              <select name="salarieId" required>
                {salaries?.filter((s) => s.actif).map((s) => <option key={s.id} value={s.id}>{s.prenom} {s.nom}</option>)}
              </select>
            </Champ>
            {EQUIPEMENTS.map(([cle, texte]) => (
              <label key={cle} className="case"><input type="checkbox" name={cle} /> {texte}</label>
            ))}
            <Champ libelle="Détails (facultatif)"><textarea name="details" maxLength={500} /></Champ>
          </Formulaire>
        </Dialogue>
      )}
    </Carte>
  )
}
