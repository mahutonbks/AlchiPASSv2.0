import { useState } from 'react'
import { api, useDonnees } from '@alchipass/commun/api.ts'
import {
  Carte, Champ, Dialogue, DialogueSecret, Erreur, Formulaire, Pastille, Tableau, useAction, type SecretAffiche,
} from '@alchipass/commun/composants.tsx'
import { LIBELLE_FONCTION } from '@alchipass/commun/format.ts'
import type { Salarie, Site } from '@alchipass/commun/types.ts'

export function Salaries() {
  const salaries = useDonnees<Salarie[]>('/salaries')
  const sites = useDonnees<Site[]>('/sites')
  const [edite, setEdite] = useState<Salarie | 'nouveau'>()
  const [secret, setSecret] = useState<SecretAffiche>()
  const { erreur, enCours, executer } = useAction()

  const attribuerPin = (s: Salarie) => {
    if (!window.confirm(`Donner un nouveau PIN à ${s.prenom} ${s.nom} ? L’ancien ne marchera plus.`)) return
    void executer(async () => {
      const { pin } = await api<{ pin: string }>('PUT', `/auth/salaries/${s.id}/pin`)
      setSecret({
        titre: `PIN de ${s.prenom} ${s.nom}`,
        valeur: pin,
        aide: `À remettre au salarié avec son numéro : ${s.id}.`,
      })
    })
  }

  return (
    <Carte titre="Salariés" actions={
      <button className="principal" disabled={!sites.donnees?.length} onClick={() => setEdite('nouveau')}>Ajouter</button>
    }>
      <Erreur message={erreur ?? salaries.erreur ?? sites.erreur} />
      {sites.donnees?.length === 0 && <p>Un administrateur doit d’abord créer un site, dans Configuration.</p>}
      <Tableau colonnes={['N°', 'Nom', 'Fonction', 'Site', 'Contrat', 'État', '']} vide="Aucun salarié."
        lignes={salaries.donnees?.map((s) => (
          <tr key={s.id}>
            <td>{s.id}</td>
            <td>{s.prenom} {s.nom}</td>
            <td>{LIBELLE_FONCTION[s.fonction]}</td>
            <td>{sites.donnees?.find((x) => x.id === s.siteId)?.nom}</td>
            <td>{s.heuresHebdo} h</td>
            <td><Pastille ton={s.actif ? 'vert' : 'gris'}>{s.actif ? 'Actif' : 'Désactivé'}</Pastille></td>
            <td className="actions">
              <button onClick={() => setEdite(s)}>Modifier</button>
              {s.actif && <button disabled={enCours} onClick={() => attribuerPin(s)}>Nouveau PIN</button>}
            </td>
          </tr>
        ))} />
      {edite && sites.donnees && (
        <FicheSalarie salarie={edite === 'nouveau' ? undefined : edite} sites={sites.donnees}
          fermer={() => setEdite(undefined)}
          enregistre={() => { setEdite(undefined); salaries.recharger() }} />
      )}
      {secret && <DialogueSecret secret={secret} fermer={() => setSecret(undefined)} />}
    </Carte>
  )
}

type PropsFiche = { salarie: Salarie | undefined; sites: Site[]; fermer: () => void; enregistre: () => void }

function FicheSalarie({ salarie, sites, fermer, enregistre }: PropsFiche) {
  async function envoyer(d: FormData) {
    const donnees = {
      nom: d.get('nom'),
      prenom: d.get('prenom'),
      fonction: d.get('fonction'),
      siteId: Number(d.get('siteId')),
      heuresHebdo: Number(d.get('heuresHebdo')),
    }
    if (salarie) await api('PUT', `/salaries/${salarie.id}`, { ...donnees, actif: d.get('actif') === 'on' })
    else await api('POST', '/salaries', donnees)
    enregistre()
  }
  return (
    <Dialogue titre={salarie ? 'Modifier le salarié' : 'Nouveau salarié'} fermer={fermer}>
      <Formulaire bouton="Enregistrer" envoyer={envoyer}>
        <Champ libelle="Prénom"><input name="prenom" defaultValue={salarie?.prenom} maxLength={80} required /></Champ>
        <Champ libelle="Nom"><input name="nom" defaultValue={salarie?.nom} maxLength={80} required /></Champ>
        <Champ libelle="Fonction">
          <select name="fonction" defaultValue={salarie?.fonction ?? 'OPERATEUR'}>
            {Object.entries(LIBELLE_FONCTION).map(([valeur, texte]) => <option key={valeur} value={valeur}>{texte}</option>)}
          </select>
        </Champ>
        <Champ libelle="Site">
          <select name="siteId" defaultValue={salarie?.siteId}>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
          </select>
        </Champ>
        <Champ libelle="Heures par semaine">
          <input name="heuresHebdo" type="number" min={1} max={48} defaultValue={salarie?.heuresHebdo ?? 35} required />
        </Champ>
        {salarie && (
          <label className="case">
            <input name="actif" type="checkbox" defaultChecked={salarie.actif} /> Actif (décocher coupe son accès)
          </label>
        )}
      </Formulaire>
    </Dialogue>
  )
}
