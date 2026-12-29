import { useState } from 'react'
import { api, useDonnees } from '@alchipass/commun/api.ts'
import {
  Carte, Champ, DialogueSecret, Erreur, Formulaire, Pastille, Tableau, useAction, type SecretAffiche,
} from '@alchipass/commun/composants.tsx'
import type { Badge, Borne, Compte, Site } from '@alchipass/commun/types.ts'

export function Configuration() {
  const sites = useDonnees<Site[]>('/sites')
  const bornes = useDonnees<Borne[]>('/auth/bornes')
  const comptes = useDonnees<Compte[]>('/auth/comptes')
  const badges = useDonnees<Badge[]>('/casques/badges')
  const [secret, setSecret] = useState<SecretAffiche>()
  const { erreur, enCours, executer } = useAction()

  const confirmer = (question: string, chemin: string, recharger: () => void) => {
    if (!window.confirm(question)) return
    void executer(async () => {
      await api('DELETE', chemin)
      recharger()
    })
  }

  return (
    <>
      <Erreur message={erreur ?? sites.erreur ?? bornes.erreur ?? comptes.erreur ?? badges.erreur} />
      <div className="colonnes">
        <Carte titre="Sites">
          <Tableau colonnes={['Nom', '']} vide="Aucun site : commencez par en créer un."
            lignes={sites.donnees?.map((s) => (
              <tr key={s.id}>
                <td>{s.nom}</td>
                <td>
                  <button disabled={enCours} onClick={() => {
                    const nom = window.prompt('Nouveau nom du site', s.nom)?.trim()
                    if (!nom || nom === s.nom) return
                    void executer(async () => {
                      await api('PUT', `/sites/${s.id}`, { nom })
                      sites.recharger()
                    })
                  }}>Renommer</button>
                </td>
              </tr>
            ))} />
          <Formulaire className="en-ligne" bouton="Ajouter" envoyer={async (d) => {
            await api('POST', '/sites', { nom: d.get('nom') })
            sites.recharger()
          }}>
            <Champ libelle="Nouveau site"><input name="nom" maxLength={80} required /></Champ>
          </Formulaire>
        </Carte>

        <Carte titre="Bornes">
          <Tableau colonnes={['Nom', 'Site', 'État', '']} vide="Aucune borne."
            lignes={bornes.donnees?.map((b) => (
              <tr key={b.id}>
                <td>{b.nom}</td>
                <td>{sites.donnees?.find((s) => s.id === b.siteId)?.nom}</td>
                <td><Pastille ton={b.active ? 'vert' : 'gris'}>{b.active ? 'Active' : 'Révoquée'}</Pastille></td>
                <td>{b.active && (
                  <button disabled={enCours} onClick={() => confirmer(
                    `Révoquer « ${b.nom} » ? Elle ne pourra plus pointer, sans retour possible.`,
                    `/auth/bornes/${b.id}`, bornes.recharger,
                  )}>Révoquer</button>
                )}</td>
              </tr>
            ))} />
          <Formulaire className="en-ligne" bouton="Ajouter" envoyer={async (d) => {
            const nom = String(d.get('nom'))
            const { jeton } = await api<{ jeton: string }>('POST', '/auth/bornes', { nom, siteId: Number(d.get('siteId')) })
            setSecret({ titre: `Jeton de la borne ${nom}`, valeur: jeton, aide: 'À recopier dans la configuration de la borne.' })
            bornes.recharger()
          }}>
            <Champ libelle="Nouvelle borne"><input name="nom" maxLength={50} required /></Champ>
            <Champ libelle="Site">
              <select name="siteId" required>
                {sites.donnees?.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
              </select>
            </Champ>
          </Formulaire>
        </Carte>

        <Carte titre="Comptes de gestion">
          <Tableau colonnes={['Identifiant', 'Rôle', 'État', '']} vide="Aucun compte."
            lignes={comptes.donnees?.map((c) => (
              <tr key={c.id}>
                <td>{c.identifiant}</td>
                <td>{c.role === 'ADMIN' ? 'Admin' : 'RH'}</td>
                <td><Pastille ton={c.actif ? 'vert' : 'gris'}>{c.actif ? 'Actif' : 'Désactivé'}</Pastille></td>
                <td>{c.actif && (
                  <button disabled={enCours} onClick={() => confirmer(
                    `Désactiver le compte « ${c.identifiant} » ?`, `/auth/comptes/${c.id}`, comptes.recharger,
                  )}>Désactiver</button>
                )}</td>
              </tr>
            ))} />
          <Formulaire className="en-ligne" bouton="Ajouter" envoyer={async (d) => {
            const identifiant = String(d.get('identifiant'))
            const { motDePasse } = await api<{ motDePasse: string }>('POST', '/auth/comptes', { identifiant, role: d.get('role') })
            setSecret({
              titre: `Mot de passe de ${identifiant}`,
              valeur: motDePasse,
              aide: 'À transmettre à la personne, qui pourra le changer dans « Mon compte ».',
            })
            comptes.recharger()
          }}>
            <Champ libelle="Nouveau compte"><input name="identifiant" minLength={3} maxLength={50} required autoComplete="off" /></Champ>
            <Champ libelle="Rôle">
              <select name="role"><option value="RH">RH</option><option value="ADMIN">Admin</option></select>
            </Champ>
          </Formulaire>
        </Carte>

        <Carte titre="Badges de gestion">
          <Tableau colonnes={['Compte', 'Puce', '']} vide="Aucun badge."
            lignes={badges.donnees?.map((b) => (
              <tr key={b.id}>
                <td>{comptes.donnees?.find((c) => c.id === b.accesId)?.identifiant}</td>
                <td><code>{b.uid}</code></td>
                <td>
                  <button disabled={enCours} onClick={() => confirmer(
                    `Supprimer le badge ${b.uid} ?`, `/casques/badges/${b.id}`, badges.recharger,
                  )}>Supprimer</button>
                </td>
              </tr>
            ))} />
          <Formulaire className="en-ligne" bouton="Ajouter" envoyer={async (d) => {
            await api('POST', '/casques/badges', { uid: d.get('uid'), accesId: Number(d.get('accesId')) })
            badges.recharger()
          }}>
            <Champ libelle="Identifiant de la puce">
              <input name="uid" required pattern="\s*([0-9A-Fa-f]{8}|[0-9A-Fa-f]{14}|[0-9A-Fa-f]{20})\s*"
                title="8, 14 ou 20 caractères, 0-9 et A-F" />
            </Champ>
            <Champ libelle="Compte">
              <select name="accesId" required>
                {comptes.donnees?.filter((c) => c.actif).map((c) => <option key={c.id} value={c.id}>{c.identifiant}</option>)}
              </select>
            </Champ>
          </Formulaire>
        </Carte>
      </div>
      {secret && <DialogueSecret secret={secret} fermer={() => setSecret(undefined)} />}
    </>
  )
}
