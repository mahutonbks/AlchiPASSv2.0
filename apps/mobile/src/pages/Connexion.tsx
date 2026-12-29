import { api } from '@alchipass/commun/api.ts'
import { Champ, Formulaire } from '@alchipass/commun/composants.tsx'
import { useFile } from '../file.ts'

export function Connexion({ connecte }: { connecte: () => Promise<void> }) {
  const enAttente = useFile().filter((p) => !p.refus).length
  return (
    <main className="connexion">
      <img src="/mobile/icone-192.png" alt="AlchiPASS" />
      <h1>Espace collecteur</h1>
      {enAttente > 0 && (
        <p role="status">{enAttente} pointage(s) à envoyer : reconnectez-vous pour les transmettre.</p>
      )}
      <Formulaire bouton="Se connecter" envoyer={async (d) => {
        await api('POST', '/auth/pin', { salarieId: Number(d.get('numero')), pin: d.get('pin') })
        await connecte()
      }}>
        <Champ libelle="Numéro de salarié">
          <input name="numero" type="number" min={1} inputMode="numeric" autoComplete="username" required />
        </Champ>
        <Champ libelle="PIN à 6 chiffres">
          <input name="pin" type="password" inputMode="numeric" pattern="\d{6}" maxLength={6}
            autoComplete="current-password" required />
        </Champ>
      </Formulaire>
      <p className="discret">Réservé aux collecteurs. Les opérateurs pointent sur la borne.</p>
    </main>
  )
}
