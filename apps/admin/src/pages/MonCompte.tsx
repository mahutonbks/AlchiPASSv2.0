import { useState } from 'react'
import { api } from '@alchipass/commun/api.ts'
import { Carte, Champ, Formulaire } from '@alchipass/commun/composants.tsx'

export function MonCompte() {
  const [change, setChange] = useState(false)
  return (
    <Carte titre="Changer de mot de passe">
      {change && <p role="status">Mot de passe changé. Vos autres sessions ont été fermées.</p>}
      <Formulaire bouton="Changer" envoyer={async (d) => {
        setChange(false)
        if (d.get('nouveau') !== d.get('confirmation')) throw new Error('Les deux mots de passe diffèrent')
        await api('PUT', '/auth/mot-de-passe', { ancien: d.get('ancien'), nouveau: d.get('nouveau') })
        setChange(true)
      }}>
        <Champ libelle="Mot de passe actuel">
          <input name="ancien" type="password" autoComplete="current-password" required />
        </Champ>
        <Champ libelle="Nouveau mot de passe (12 caractères minimum)">
          <input name="nouveau" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        </Champ>
        <Champ libelle="Confirmation">
          <input name="confirmation" type="password" autoComplete="new-password" required />
        </Champ>
      </Formulaire>
    </Carte>
  )
}
