import { api } from '@alchipass/commun/api.ts'

export type EtatPush = 'indisponible' | 'a-installer' | 'inactif' | 'refuse' | 'actif'

const gere = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const lireCle = async () => (await api<{ cle: string | null }>('GET', '/notifications/push')).cle
const enregistrer = (abonnement: PushSubscription) =>
  api('PUT', '/notifications/push/abonnement', abonnement.toJSON())

/** Redonne aussi l'abonnement au serveur : il a pu changer, ou servir à un autre salarié. */
export async function etatPush(): Promise<EtatPush> {
  if (!gere()) return /iPhone|iPad/.test(navigator.userAgent) ? 'a-installer' : 'indisponible'
  if (!(await lireCle())) return 'indisponible'
  if (Notification.permission === 'denied') return 'refuse'
  const abonnement = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
  if (!abonnement) return 'inactif'
  await enregistrer(abonnement)
  return 'actif'
}

export async function activerPush(): Promise<EtatPush> {
  if (await Notification.requestPermission() !== 'granted') return 'refuse'
  const cle = await lireCle()
  if (!cle) return 'indisponible'
  const { pushManager } = await navigator.serviceWorker.ready
  await enregistrer(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle }))
  return 'actif'
}

export async function desactiverPush(): Promise<void> {
  if (!gere()) return
  const abonnement = await (await navigator.serviceWorker.getRegistration('/mobile/'))?.pushManager.getSubscription()
  if (!abonnement) return
  await api('DELETE', '/notifications/push/abonnement', { endpoint: abonnement.endpoint })
  await abonnement.unsubscribe()
}
