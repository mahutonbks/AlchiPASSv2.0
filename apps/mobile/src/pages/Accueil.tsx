import { useCallback, useEffect, useState } from 'react'
import { api, useDonnees } from '@alchipass/commun/api.ts'
import { Carte, Champ, Dialogue, Erreur, Formulaire, useAction } from '@alchipass/commun/composants.tsx'
import { aujourdhui, EQUIPEMENTS, instant, LIBELLE_POINTAGE } from '@alchipass/commun/format.ts'
import type { Epi, JourPlanning, Pause, TypePointage } from '@alchipass/commun/types.ts'
import { POSSIBLES, type PropsPage } from '../App.tsx'
import { aEnvoyer, ajouter, retirer, synchroniser, useFile, type EnAttente } from '../file.ts'
import { activerPush, etatPush, type EtatPush } from '../push.ts'
import { ecrire, lire } from '../stockage.ts'

const ACTUALISATION = 30_000

type Notification = { id: number; type: string; message: string }

export function Accueil({ profil }: PropsPage) {
  const file = useFile(profil.id)
  const [possibles, setPossibles] = useState(() => lire<TypePointage[]>(POSSIBLES) ?? [])
  const [horsLigne, setHorsLigne] = useState(!navigator.onLine)
  const [epiDemande, setEpiDemande] = useState(false)
  const notifications = useDonnees<Notification[]>('/notifications/moi', ACTUALISATION)

  const retenir = useCallback((types: TypePointage[]) => {
    setPossibles(types)
    ecrire(POSSIBLES, types)
  }, [])

  const actualiser = useCallback(async () => {
    await synchroniser(profil.id)
    try {
      const types = await api<TypePointage[]>('GET', '/pointages/possibles')
      setHorsLigne(false)
      // Un pointage fait entre-temps rend cette réponse périmée.
      if (aEnvoyer(profil.id).length === 0) retenir(types)
    } catch {
      setHorsLigne(true)
    }
  }, [profil.id, retenir])

  useEffect(() => {
    const surRetour = () => { if (!document.hidden) void actualiser() }
    void actualiser()
    const minuteur = setInterval(surRetour, ACTUALISATION)
    window.addEventListener('online', surRetour)
    window.addEventListener('offline', surRetour)
    document.addEventListener('visibilitychange', surRetour)
    return () => {
      clearInterval(minuteur)
      window.removeEventListener('online', surRetour)
      window.removeEventListener('offline', surRetour)
      document.removeEventListener('visibilitychange', surRetour)
    }
  }, [actualiser])

  function pointer(pointage: Pick<EnAttente, 'type' | 'epi'>) {
    ajouter({ salarieId: profil.id, ...pointage })
    retenir([pointage.type === 'DEBUT_PAUSE' ? 'FIN_PAUSE' : 'DEBUT_PAUSE'])
    void actualiser()
  }

  const enPause = possibles.includes('FIN_PAUSE')
  // Hors ligne, l'arrivée pointée sur la borne peut ne pas être connue du téléphone.
  const peutCommencer = possibles.includes('DEBUT_PAUSE') || (horsLigne && !enPause)

  return (
    <>
      {horsLigne && (
        <p className="bandeau" role="status">Hors ligne : vos pointages sont gardés et partiront au retour du réseau.</p>
      )}
      <section className="carte pointer">
        {enPause ? (
          <>
            <p>Vous êtes en pause.</p>
            <button className="principal" onClick={() => setEpiDemande(true)}>Terminer ma pause</button>
          </>
        ) : peutCommencer ? (
          <>
            {possibles.length > 0 && <p>Vous êtes au travail.</p>}
            <button className="principal" onClick={() => pointer({ type: 'DEBUT_PAUSE' })}>Commencer ma pause</button>
          </>
        ) : (
          <p>Pointez votre arrivée sur la borne pour pouvoir prendre vos pauses ici.</p>
        )}
        <Envois file={file} />
      </section>

      {notifications.donnees?.map((n) => n.type === 'DEMANDE_AVIS'
        ? <DemandeAvis key={n.id} notification={n} fait={notifications.recharger} />
        : (
          <section key={n.id} className="carte rappel">
            <p>{n.message}</p>
            <button onClick={() => { void api('POST', `/notifications/moi/${n.id}/lire`).finally(notifications.recharger) }}>
              Compris
            </button>
          </section>
        ))}

      <Journee />
      <Rappels />

      {epiDemande && (
        <Dialogue titre="Retour de pause" fermer={() => setEpiDemande(false)}>
          <Formulaire bouton="Terminer ma pause" envoyer={async (d) => {
            const epi = Object.fromEntries(EQUIPEMENTS.map(([cle]) => [cle, d.has(cle)])) as Epi
            setEpiDemande(false)
            pointer({ type: 'FIN_PAUSE', epi })
          }}>
            <p>Cochez les équipements que vous portez.</p>
            {EQUIPEMENTS.map(([cle, texte]) => (
              <label key={cle} className="case grande"><input type="checkbox" name={cle} /> {texte}</label>
            ))}
            <p className="discret">Un équipement manquant est signalé aux RH, votre pointage est quand même enregistré.</p>
          </Formulaire>
        </Dialogue>
      )}
    </>
  )
}

function Envois({ file }: { file: EnAttente[] }) {
  if (file.length === 0) return null
  return (
    <ul className="envois">
      {file.map((p) => (
        <li key={p.cle}>
          {LIBELLE_POINTAGE[p.type]}, {instant(new Date(p.faitLe).toISOString())} :{' '}
          {p.refus ? (
            <>
              <strong>refusé</strong> ({p.refus}). Prévenez les RH pour le faire corriger.{' '}
              <button onClick={() => retirer(p.cle)}>Compris</button>
            </>
          ) : 'en attente d’envoi'}
        </li>
      ))}
    </ul>
  )
}

function Journee() {
  const jour = aujourdhui()
  const planning = useDonnees<JourPlanning[]>(`/planning/moi?du=${jour}&au=${jour}`)
  const pauses = useDonnees<Pause[]>('/planning/pauses')
  if (!planning.donnees) return null
  const prevu = planning.donnees[0]
  return (
    <Carte titre="Aujourd’hui">
      {prevu?.nature === 'TRAVAIL' ? (
        <>
          <p>Poste de <strong>{prevu.debut}</strong> à <strong>{prevu.fin}</strong></p>
          <ul>{pauses.donnees?.map((p) => <li key={p.id}>{p.libelle} : {p.debut} – {p.fin}</li>)}</ul>
        </>
      ) : <p>Pas de poste prévu.</p>}
    </Carte>
  )
}

function DemandeAvis({ notification, fait }: { notification: Notification; fait: () => void }) {
  return (
    <Carte titre="Votre journée">
      <Formulaire bouton="Envoyer mon avis" envoyer={async (d) => {
        await api('POST', '/avis/moi', { note: Number(d.get('note')), commentaire: d.get('commentaire') })
        fait()
      }}>
        <fieldset className="notes">
          <legend>{notification.message}</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n}><input type="radio" name="note" value={n} required /> {n}</label>
          ))}
        </fieldset>
        <p className="discret">1 : très mauvaise, 5 : très bonne.</p>
        <Champ libelle="Commentaire (facultatif)"><textarea name="commentaire" maxLength={500} /></Champ>
      </Formulaire>
      <button className="lien" onClick={() => { void api('POST', `/notifications/moi/${notification.id}/lire`).finally(fait) }}>
        Pas aujourd’hui
      </button>
    </Carte>
  )
}

function Rappels() {
  const [etat, setEtat] = useState<EtatPush>()
  const { erreur, enCours, executer } = useAction()
  useEffect(() => { etatPush().then(setEtat, () => setEtat(undefined)) }, [])

  if (etat === 'a-installer') {
    return <p className="discret">Pour recevoir les rappels : bouton Partager, puis « Sur l’écran d’accueil ».</p>
  }
  if (etat === 'refuse') {
    return <p className="discret">Rappels bloqués : autorisez les notifications d’AlchiPASS dans les réglages du téléphone.</p>
  }
  if (etat !== 'inactif') return null
  return (
    <Carte titre="Rappels sur ce téléphone">
      <p>Soyez prévenu avant votre poste et vos pauses, même application fermée.</p>
      <Erreur message={erreur} />
      <button disabled={enCours} onClick={() => { void executer(async () => setEtat(await activerPush())) }}>
        Activer les rappels
      </button>
    </Carte>
  )
}
