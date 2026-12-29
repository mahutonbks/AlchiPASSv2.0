import { useState } from 'react'
import { api, useDonnees } from '@alchipass/commun/api.ts'
import { Carte, Champ, Dialogue, Erreur, Formulaire, Pastille, Tableau, useAction } from '@alchipass/commun/composants.tsx'
import { aujourdhui } from '@alchipass/commun/format.ts'
import type { Attribution, Casque, Salarie } from '@alchipass/commun/types.ts'

const ETATS = {
  ACTIF: { ton: 'vert', texte: 'Actif' },
  DEFECTUEUX: { ton: 'orange', texte: 'Défectueux' },
  INACTIF: { ton: 'gris', texte: 'Inactif' },
} as const

export function Casques() {
  const casques = useDonnees<Casque[]>('/casques')
  const [edite, setEdite] = useState<Casque | 'nouveau'>()
  const casque = edite === 'nouveau' ? undefined : edite

  return (
    <>
      <Attributions casques={casques.donnees} />
      <Carte titre="Inventaire" actions={<button className="principal" onClick={() => setEdite('nouveau')}>Ajouter</button>}>
        <Erreur message={casques.erreur} />
        <Tableau colonnes={['Numéro', 'Puce', 'État', '']} vide="Aucun casque."
          lignes={casques.donnees?.map((c) => (
            <tr key={c.id}>
              <td>{c.numero}</td>
              <td><code>{c.uid}</code></td>
              <td><Pastille ton={ETATS[c.etat].ton}>{ETATS[c.etat].texte}</Pastille></td>
              <td><button onClick={() => setEdite(c)}>Modifier</button></td>
            </tr>
          ))} />
      </Carte>
      {edite && (
        <Dialogue titre={casque ? 'Modifier le casque' : 'Nouveau casque'} fermer={() => setEdite(undefined)}>
          <Formulaire bouton="Enregistrer" envoyer={async (d) => {
            const donnees = { numero: d.get('numero'), uid: d.get('uid') }
            await (casque
              ? api('PUT', `/casques/${casque.id}`, { ...donnees, etat: d.get('etat') })
              : api('POST', '/casques', donnees))
            setEdite(undefined)
            casques.recharger()
          }}>
            <Champ libelle="Numéro"><input name="numero" defaultValue={casque?.numero} maxLength={20} required /></Champ>
            <Champ libelle="Identifiant de la puce (8, 14 ou 20 caractères, 0-9 et A-F)">
              <input name="uid" defaultValue={casque?.uid} required
                pattern="\s*([0-9A-Fa-f]{8}|[0-9A-Fa-f]{14}|[0-9A-Fa-f]{20})\s*" />
            </Champ>
            {casque && (
              <Champ libelle="État">
                <select name="etat" defaultValue={casque.etat}>
                  {Object.entries(ETATS).map(([valeur, { texte }]) => <option key={valeur} value={valeur}>{texte}</option>)}
                </select>
              </Champ>
            )}
          </Formulaire>
        </Dialogue>
      )}
    </>
  )
}

function Attributions({ casques }: { casques: Casque[] | undefined }) {
  const [jour, setJour] = useState(aujourdhui)
  const salaries = useDonnees<Salarie[]>('/salaries')
  const attributions = useDonnees<Attribution[]>(`/casques/attributions?jour=${jour}`)
  const { erreur, enCours, executer } = useAction()

  const changer = (salarieId: number, actuelle: Attribution | undefined, casqueId: string) => executer(async () => {
    try {
      if (casqueId) await api('POST', '/casques/attributions', { casqueId: Number(casqueId), salarieId, jour })
      else if (actuelle) await api('DELETE', `/casques/attributions/${actuelle.id}`)
    } finally {
      attributions.recharger()
    }
  })

  return (
    <Carte titre="Casques du jour" actions={
      <Champ libelle="Jour">
        <input type="date" value={jour} onChange={(e) => { if (e.target.value) setJour(e.target.value) }} />
      </Champ>
    }>
      <Erreur message={erreur ?? attributions.erreur ?? salaries.erreur} />
      <Tableau colonnes={['Salarié', 'Casque']} vide="Aucun salarié actif."
        lignes={attributions.donnees && casques && salaries.donnees?.filter((s) => s.actif).map((s) => {
          const actuelle = attributions.donnees?.find((a) => a.salarieId === s.id)
          const pris = new Set(attributions.donnees?.filter((a) => a !== actuelle).map((a) => a.casqueId))
          return (
            <tr key={s.id}>
              <td>{s.prenom} {s.nom}</td>
              <td>
                <select aria-label={`Casque de ${s.prenom} ${s.nom}`} value={actuelle?.casqueId ?? ''}
                  disabled={enCours || jour < aujourdhui()}
                  onChange={(e) => { void changer(s.id, actuelle, e.target.value) }}>
                  <option value="">Aucun</option>
                  {casques.filter((c) => c.id === actuelle?.casqueId || (c.etat === 'ACTIF' && !pris.has(c.id)))
                    .map((c) => <option key={c.id} value={c.id}>{c.numero}</option>)}
                </select>
              </td>
            </tr>
          )
        })} />
    </Carte>
  )
}
