import { generateVAPIDKeys, sendNotification, WebPushError, type PushSubscription } from 'web-push'
import type { Db } from '../../core/db.ts'
import type { TypeNotification } from './repository.ts'

export type AEnvoyer = { salarieId: number; type: TypeNotification; message: string }
type Cles = { publicKey: string; privateKey: string }
type Envoi = (abonnement: PushSubscription, contenu: string, cles: Cles & { subject: string }) => Promise<unknown>
type Ligne = { id: number; endpoint: string; p256dh: string; auth: string }

export type OptionsPush = {
  /** mailto: ou https:, exigé par les services de notification ; sans lui, rien n'est envoyé. */
  contact?: string | undefined
  envoi?: Envoi
}

const VALIDITE_S = 30 * 60
const envoyerWebPush: Envoi = (abonnement, contenu, vapidDetails) =>
  sendNotification(abonnement, contenu, { vapidDetails, TTL: VALIDITE_S, urgency: 'high', timeout: 10_000 })

export type PushService = ReturnType<typeof creerPushService>

export function creerPushService(db: Db, { contact, envoi = envoyerWebPush }: OptionsPush = {}) {
  const lireCles = db.prepare<[], Cles>('SELECT publique AS publicKey, privee AS privateKey FROM cles_push')
  const insererCles = db.prepare('INSERT INTO cles_push (id, publique, privee) VALUES (1, ?, ?)')
  const abonner = db.prepare(`
    INSERT INTO abonnements_push (salarie_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
    ON CONFLICT (endpoint) DO UPDATE
      SET salarie_id = excluded.salarie_id, p256dh = excluded.p256dh, auth = excluded.auth`)
  const desabonner = db.prepare('DELETE FROM abonnements_push WHERE endpoint = ? AND salarie_id = ?')
  const supprimer = db.prepare('DELETE FROM abonnements_push WHERE id = ?')
  const duSalarie = db.prepare<[number], Ligne>(
    'SELECT id, endpoint, p256dh, auth FROM abonnements_push WHERE salarie_id = ?',
  )

  function cles(): Cles {
    const existantes = lireCles.get()
    if (existantes) return existantes
    const nouvelles = generateVAPIDKeys()
    insererCles.run(nouvelles.publicKey, nouvelles.privateKey)
    return nouvelles
  }

  return {
    clePublique: (): string | null => (contact ? cles().publicKey : null),
    abonner(salarieId: number, { endpoint, keys }: PushSubscription): void {
      abonner.run(salarieId, endpoint, keys.p256dh, keys.auth)
    },
    desabonner(salarieId: number, endpoint: string): void {
      desabonner.run(endpoint, salarieId)
    },

    async envoyer(notifications: AEnvoyer[]): Promise<void> {
      if (!contact) return
      const vapid = { subject: contact, ...cles() }
      await Promise.all(notifications.flatMap(({ salarieId, type, message }) =>
        duSalarie.all(salarieId).map(async ({ id, endpoint, p256dh, auth }) => {
          try {
            await envoi({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ type, message }), vapid)
          } catch (err) {
            const statut = err instanceof WebPushError ? err.statusCode : undefined
            if (statut === 404 || statut === 410) supprimer.run(id) // désinstallé ou autorisation retirée
            else console.error('Envoi push', new URL(endpoint).host, statut ?? err)
          }
        })))
    },
  }
}
