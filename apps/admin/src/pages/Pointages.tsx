import { useState } from 'react'
import { api, useDonnees } from '@alchipass/commun/api.ts'
import {
  Carte, Champ, ChoixPeriode, Dialogue, Erreur, Formulaire, Pastille, Tableau, useAction,
} from '@alchipass/commun/composants.tsx'
import {
  aujourdhui, dateCourte, decrireEcart, duree, heure, instant, instantParis, jourParis, LIBELLE_POINTAGE, listerEpi,
  lundiDe, nommer,
} from '@alchipass/commun/format.ts'
import type { Correction, Ecart, Pointage, Poste, Salarie, Secours, TypePointage } from '@alchipass/commun/types.ts'

type Demande = { mode: 'ajouter' } | { mode: 'modifier' | 'annuler'; pointage: Pointage }

export function Pointages() {
  const salaries = useDonnees<Salarie[]>('/salaries')
  const [choisi, setChoisi] = useState<number>()
  const [periode, setPeriode] = useState(() => ({ du: lundiDe(aujourdhui()), au: aujourdhui() }))
  const [demande, setDemande] = useState<Demande>()

  const salarieId = choisi ?? salaries.donnees?.[0]?.id
  const dates = `du=${periode.du}&au=${periode.au}`
  const filtre = salarieId === undefined ? null : `salarieId=${salarieId}&${dates}`
  const postes = useDonnees<Poste[]>(filtre && `/pointages?${filtre}`)
  const ecarts = useDonnees<Ecart[]>(`/planning/ecarts?${dates}`)
  // Les corrections sont listées par date de saisie, souvent postérieure à la période affichée.
  const corrections = useDonnees<Correction[]>(filtre && `/pointages/corrections?${filtre}`)
  const total = postes.donnees?.reduce((somme, p) => somme + p.minutesTravail, 0) ?? 0

  return (
    <>
      <SecoursAVerifier salaries={salaries.donnees} />
      <Carte titre="Temps de travail" actions={
        <button className="principal" disabled={salarieId === undefined} onClick={() => setDemande({ mode: 'ajouter' })}>
          Ajouter un pointage oublié
        </button>
      }>
        <div className="filtres">
          <Champ libelle="Salarié">
            <select value={salarieId ?? ''} onChange={(e) => setChoisi(Number(e.target.value))}>
              {salaries.donnees?.map((s) => (
                <option key={s.id} value={s.id}>{s.prenom} {s.nom}{s.actif ? '' : ' (désactivé)'}</option>
              ))}
            </select>
          </Champ>
          <ChoixPeriode periode={periode} changer={setPeriode} />
          <p>Total : <strong>{duree(total)}</strong></p>
        </div>
        <Erreur message={salaries.erreur ?? postes.erreur ?? ecarts.erreur} />
        <Tableau colonnes={['Jour', 'Pointages', 'Travail', 'Pause', 'Remarques']} vide="Aucun pointage sur cette période."
          lignes={postes.donnees?.map((poste) => (
            <tr key={`${poste.pointages[0]?.source}-${poste.pointages[0]?.id}`}>
              <td>{dateCourte(poste.jour)}</td>
              <td>
                <ul className="pointages">
                  {poste.pointages.map((p) => (
                    <li key={`${p.source}-${p.id}`}>
                      <strong>{heure(p.horodatage)}</strong> {LIBELLE_POINTAGE[p.type]}
                      {p.source === 'CORRECTION' && <Pastille ton="gris">corrigé</Pastille>}
                      {p.horsLigne && <Pastille ton="gris">hors ligne</Pastille>}
                      {p.epi && listerEpi(p.epi, false) && (
                        <Pastille ton="orange">sans {listerEpi(p.epi, false).toLowerCase()}</Pastille>
                      )}
                      <button onClick={() => setDemande({ mode: 'modifier', pointage: p })}>Modifier</button>
                      <button onClick={() => setDemande({ mode: 'annuler', pointage: p })}>Annuler</button>
                    </li>
                  ))}
                </ul>
              </td>
              <td>{duree(poste.minutesTravail)}</td>
              <td>{duree(poste.minutesPause)}</td>
              <td>
                {poste.enCours && <Pastille ton="vert">En cours</Pastille>}
                {poste.anomalie && <Pastille ton="rouge">À vérifier</Pastille>}
              </td>
            </tr>
          ))} />
      </Carte>
      <Carte titre="Écarts avec le planning">
        <Tableau colonnes={['Jour', 'Écart']} vide="Aucun écart."
          lignes={ecarts.donnees?.filter((e) => e.salarieId === salarieId).map((e) => (
            <tr key={`${e.jour}-${e.type}`}><td>{dateCourte(e.jour)}</td><td>{decrireEcart(e)}</td></tr>
          ))} />
      </Carte>
      <Carte titre="Corrections saisies pendant la période">
        <Erreur message={corrections.erreur} />
        <Tableau colonnes={['Saisie le', 'Correction', 'Motif']} vide="Aucune correction."
          lignes={corrections.donnees?.map((c) => (
            <tr key={c.id}>
              <td>{instant(c.creeLe)}</td>
              <td>{decrireCorrection(c)}</td>
              <td>{c.motif}</td>
            </tr>
          ))} />
      </Carte>
      {demande && salarieId !== undefined && (
        <FicheCorrection salarieId={salarieId} demande={demande} fermer={() => setDemande(undefined)}
          enregistre={() => {
            setDemande(undefined)
            postes.recharger()
            ecarts.recharger()
            corrections.recharger()
          }} />
      )}
    </>
  )
}

/** Pointages faits avec le casque seul pendant une panne de réseau. */
function SecoursAVerifier({ salaries }: { salaries: Salarie[] | undefined }) {
  const secours = useDonnees<Secours[]>('/secours')
  const { erreur, enCours, executer } = useAction()
  const nom = nommer(salaries)
  if (!secours.donnees?.length) return <Erreur message={secours.erreur} />
  return (
    <Carte titre="À vérifier : pointages faits pendant une panne">
      <p>
        Le salarié n’a pas donné son PIN. Corrigez ou ajoutez le pointage plus bas si besoin, puis marquez la ligne vérifiée.
      </p>
      <Erreur message={erreur} />
      <Tableau colonnes={['Date', 'Borne', 'Salarié', 'Pointage', 'Résultat', '']} vide=""
        lignes={secours.donnees.map((s) => (
          <tr key={s.id}>
            <td>{instant(s.horodatage)}</td>
            <td>{s.borne}</td>
            <td>{s.salarieId === null ? <>Puce <code>{s.uid}</code></> : nom(s.salarieId)}</td>
            <td>{LIBELLE_POINTAGE[s.type]}</td>
            <td>{s.refus ? <Pastille ton="rouge">Non créé</Pastille> : <Pastille ton="vert">Créé</Pastille>} {s.refus}</td>
            <td>
              <button disabled={enCours} onClick={() => {
                void executer(async () => {
                  await api('POST', `/secours/${s.id}/verifier`)
                  secours.recharger()
                })
              }}>Vérifié</button>
            </td>
          </tr>
        ))} />
    </Carte>
  )
}

function decrireCorrection(c: Correction): string {
  const annule = c.annulePointageId !== null || c.annuleCorrectionId !== null
  if (!c.type || !c.horodatage) return 'Annulation'
  return `${annule ? 'Remplacement par' : 'Ajout'} : ${LIBELLE_POINTAGE[c.type]}, ${instant(c.horodatage)}`
}

const TITRES = { ajouter: 'Ajouter un pointage', modifier: 'Modifier le pointage', annuler: 'Annuler le pointage' }

type PropsCorrection = { salarieId: number; demande: Demande; fermer: () => void; enregistre: () => void }

function FicheCorrection({ salarieId, demande, fermer, enregistre }: PropsCorrection) {
  const pointage = demande.mode === 'ajouter' ? undefined : demande.pointage
  async function envoyer(d: FormData) {
    const ajout = demande.mode === 'annuler' ? undefined : {
      type: d.get('type') as TypePointage,
      horodatage: new Date(instantParis(String(d.get('jour')), String(d.get('heure')))).toISOString(),
    }
    await api('POST', '/pointages/corrections', {
      salarieId,
      motif: d.get('motif'),
      annule: pointage && { source: pointage.source, id: pointage.id },
      ajout,
    })
    enregistre()
  }
  return (
    <Dialogue titre={TITRES[demande.mode]} fermer={fermer}>
      {pointage && <p>{LIBELLE_POINTAGE[pointage.type]}, {instant(pointage.horodatage)}</p>}
      <Formulaire bouton="Enregistrer la correction" envoyer={envoyer}>
        {demande.mode !== 'annuler' && (
          <>
            <Champ libelle="Type">
              <select name="type" defaultValue={pointage?.type}>
                {Object.entries(LIBELLE_POINTAGE).map(([valeur, texte]) => <option key={valeur} value={valeur}>{texte}</option>)}
              </select>
            </Champ>
            <Champ libelle="Jour">
              <input name="jour" type="date" max={aujourdhui()} required
                defaultValue={pointage ? jourParis(Date.parse(pointage.horodatage)) : aujourdhui()} />
            </Champ>
            <Champ libelle="Heure">
              <input name="heure" type="time" defaultValue={pointage && heure(pointage.horodatage)} required />
            </Champ>
          </>
        )}
        <Champ libelle="Motif"><textarea name="motif" minLength={3} maxLength={500} required /></Champ>
        <p className="discret">Le pointage d’origine reste enregistré ; votre compte et l’heure de saisie aussi.</p>
      </Formulaire>
    </Dialogue>
  )
}
