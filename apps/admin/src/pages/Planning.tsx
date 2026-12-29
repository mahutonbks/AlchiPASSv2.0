import { useState } from 'react'
import { api, useDonnees } from '@alchipass/commun/api.ts'
import { Carte, Champ, Dialogue, Erreur, Formulaire, Tableau, useAction } from '@alchipass/commun/composants.tsx'
import { ajouterJours, aujourdhui, dateCourte, lundiDe, nommer } from '@alchipass/commun/format.ts'
import type { JourPlanning, Nature, Pause, Salarie } from '@alchipass/commun/types.ts'

const NATURES: Record<Nature, string> = { TRAVAIL: 'Travail', CONGE: 'Congé', ABSENCE: 'Absence' }

function decrire(jour: JourPlanning | undefined): string {
  if (!jour) return '–'
  return jour.nature === 'TRAVAIL' ? `${jour.debut} – ${jour.fin}` : NATURES[jour.nature]
}

export function Planning() {
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()))
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i))
  const salaries = useDonnees<Salarie[]>('/salaries')
  const planning = useDonnees<JourPlanning[]>(`/planning?du=${lundi}&au=${jours[6]}`)
  const [edite, setEdite] = useState<number>()
  const [info, setInfo] = useState<string>()
  const { erreur, enCours, executer } = useAction()

  const allerA = (jour: string) => { setInfo(undefined); setLundi(jour) }
  const trouver = (salarieId: number, jour: string) =>
    planning.donnees?.find((p) => p.salarieId === salarieId && p.jour === jour)
  const copier = () => executer(async () => {
    const { joursCopies } = await api<{ joursCopies: number }>(
      'POST', '/planning/copier', { de: ajouterJours(lundi, -7), vers: lundi },
    )
    setInfo(joursCopies ? `${joursCopies} jour(s) copié(s).` : 'Rien à copier : semaine précédente vide ou jours déjà remplis.')
    planning.recharger()
  })

  return (
    <>
      <Carte titre={`Semaine du ${dateCourte(lundi)}`} actions={
        <>
          <button onClick={() => allerA(ajouterJours(lundi, -7))}>← Précédente</button>
          <button onClick={() => allerA(lundiDe(aujourdhui()))}>Cette semaine</button>
          <button onClick={() => allerA(ajouterJours(lundi, 7))}>Suivante →</button>
          <button className="principal" disabled={enCours} onClick={() => { void copier() }}>
            Copier la semaine précédente
          </button>
        </>
      }>
        <Erreur message={erreur ?? planning.erreur ?? salaries.erreur} />
        {info && <p role="status">{info}</p>}
        <Tableau colonnes={['Salarié', ...jours.map(dateCourte), '']} vide="Aucun salarié actif."
          lignes={planning.donnees && salaries.donnees?.filter((s) => s.actif).map((s) => (
            <tr key={s.id}>
              <td>{s.prenom} {s.nom}</td>
              {jours.map((jour) => {
                const p = trouver(s.id, jour)
                return <td key={jour} className={p ? `jour ${p.nature.toLowerCase()}` : 'jour'}>{decrire(p)}</td>
              })}
              <td><button onClick={() => setEdite(s.id)}>Modifier</button></td>
            </tr>
          ))} />
      </Carte>
      <Pauses />
      {edite !== undefined && (
        <EditionSemaine nom={nommer(salaries.donnees)(edite)} salarieId={edite} lundi={lundi} jours={jours}
          initial={jours.map((j) => trouver(edite, j))}
          fermer={() => setEdite(undefined)}
          enregistre={() => { setEdite(undefined); planning.recharger() }} />
      )}
    </>
  )
}

type PropsEdition = {
  nom: string
  salarieId: number
  lundi: string
  jours: string[]
  initial: (JourPlanning | undefined)[]
  fermer: () => void
  enregistre: () => void
}

function EditionSemaine({ nom, salarieId, lundi, jours, initial, fermer, enregistre }: PropsEdition) {
  const [lignes, setLignes] = useState(() => initial.map((p) => ({
    nature: p?.nature ?? '' as Nature | '', debut: p?.debut ?? '08:00', fin: p?.fin ?? '16:00',
  })))
  const changer = (i: number, champs: Partial<(typeof lignes)[number]>) =>
    setLignes(lignes.map((l, j) => (i === j ? { ...l, ...champs } : l)))

  return (
    <Dialogue titre={nom} fermer={fermer}>
      <Formulaire bouton="Enregistrer la semaine" envoyer={async () => {
        await api('PUT', `/planning/${salarieId}/${lundi}`, {
          jours: lignes.map(({ nature, debut, fin }) =>
            nature === '' ? null : nature === 'TRAVAIL' ? { nature, debut, fin } : { nature }),
        })
        enregistre()
      }}>
        {lignes.map((l, i) => {
          const jour = dateCourte(jours[i]!)
          return (
            <div key={jour} className="ligne-jour">
              <span>{jour}</span>
              <select aria-label={`${jour}, type`} value={l.nature}
                onChange={(e) => changer(i, { nature: e.target.value as Nature | '' })}>
                <option value="">Non travaillé</option>
                {Object.entries(NATURES).map(([valeur, texte]) => <option key={valeur} value={valeur}>{texte}</option>)}
              </select>
              {l.nature === 'TRAVAIL' && (
                <>
                  <input type="time" aria-label={`${jour}, début`} value={l.debut} required
                    onChange={(e) => changer(i, { debut: e.target.value })} />
                  <input type="time" aria-label={`${jour}, fin`} value={l.fin} required
                    onChange={(e) => changer(i, { fin: e.target.value })} />
                </>
              )}
            </div>
          )
        })}
        <p className="discret">Une fin plus tôt que le début correspond à un poste qui finit le lendemain.</p>
      </Formulaire>
    </Dialogue>
  )
}

function Pauses() {
  const pauses = useDonnees<Pause[]>('/planning/pauses')
  const [editee, setEditee] = useState<Pause | 'nouvelle'>()
  const { erreur, enCours, executer } = useAction()
  const pause = editee === 'nouvelle' ? undefined : editee

  return (
    <Carte titre="Pauses collectives" actions={<button onClick={() => setEditee('nouvelle')}>Ajouter</button>}>
      <Erreur message={erreur ?? pauses.erreur} />
      <Tableau colonnes={['Pause', 'Horaire', '']} vide="Aucune pause collective."
        lignes={pauses.donnees?.map((p) => (
          <tr key={p.id}>
            <td>{p.libelle}</td>
            <td>{p.debut} – {p.fin}</td>
            <td className="actions">
              <button onClick={() => setEditee(p)}>Modifier</button>
              <button disabled={enCours} onClick={() => {
                if (!window.confirm(`Supprimer « ${p.libelle} » ?`)) return
                void executer(async () => {
                  await api('DELETE', `/planning/pauses/${p.id}`)
                  pauses.recharger()
                })
              }}>Supprimer</button>
            </td>
          </tr>
        ))} />
      {editee && (
        <Dialogue titre={pause ? 'Modifier la pause' : 'Nouvelle pause'} fermer={() => setEditee(undefined)}>
          <Formulaire bouton="Enregistrer" envoyer={async (d) => {
            const corps = { libelle: d.get('libelle'), debut: d.get('debut'), fin: d.get('fin') }
            await (pause ? api('PUT', `/planning/pauses/${pause.id}`, corps) : api('POST', '/planning/pauses', corps))
            setEditee(undefined)
            pauses.recharger()
          }}>
            <Champ libelle="Libellé"><input name="libelle" defaultValue={pause?.libelle} maxLength={50} required /></Champ>
            <Champ libelle="Début"><input name="debut" type="time" defaultValue={pause?.debut} required /></Champ>
            <Champ libelle="Fin"><input name="fin" type="time" defaultValue={pause?.fin} required /></Champ>
          </Formulaire>
        </Dialogue>
      )}
    </Carte>
  )
}
