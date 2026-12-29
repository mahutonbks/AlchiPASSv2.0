import { api } from '@alchipass/commun/api.ts'
import { Champ, Formulaire } from '@alchipass/commun/composants.tsx'

export function Connexion({ connecte }: { connecte: () => Promise<void> }) {
  return (
    <main className="connexion">
      <img src="/admin/logo.png" alt="AlchiPASS" />
      <h1>Administration</h1>
      <Formulaire bouton="Se connecter" envoyer={async (d) => {
        await api('POST', '/auth/connexion', { identifiant: d.get('identifiant'), motDePasse: d.get('motDePasse') })
        await connecte()
      }}>
        <Champ libelle="Identifiant"><input name="identifiant" autoComplete="username" required autoFocus /></Champ>
        <Champ libelle="Mot de passe">
          <input name="motDePasse" type="password" autoComplete="current-password" required />
        </Champ>
      </Formulaire>
    </main>
  )
}
