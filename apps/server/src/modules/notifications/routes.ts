import { Router } from 'express'
import { z } from 'zod'
import { exigerActeur } from '../auth/middleware.ts'
import type { PushService } from './push.ts'
import type { NotificationsService } from './service.ts'

const params = z.object({ id: z.coerce.number().int().positive() })

// Le serveur appelle cette adresse : n'accepter que les services des navigateurs.
const HOTES_PUSH = /^(?:fcm\.googleapis\.com|(?:[\w-]+\.)*(?:push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/
const endpoint = z.url({ protocol: /^https$/, hostname: HOTES_PUSH }).max(2000)
  .refine((u) => new URL(u).port === '')
const cle = z.string().regex(/^[\w-]+={0,2}$/).max(200)
const corpsAbonnement = z.object({ endpoint, keys: z.object({ p256dh: cle, auth: cle }) })

export function routesNotifications(service: NotificationsService, push: PushService): Router {
  const r = Router()

  r.get('/moi', (_req, res) => {
    res.json(service.enCours(exigerActeur(res, 'SALARIE').salarieId))
  })
  r.post('/moi/:id/lire', (req, res) => {
    service.lire(params.parse(req.params).id, exigerActeur(res, 'SALARIE').salarieId)
    res.status(204).end()
  })

  r.get('/push', (_req, res) => {
    exigerActeur(res, 'SALARIE')
    res.json({ cle: push.clePublique() })
  })
  r.put('/push/abonnement', (req, res) => {
    push.abonner(exigerActeur(res, 'SALARIE').salarieId, corpsAbonnement.parse(req.body))
    res.status(204).end()
  })
  r.delete('/push/abonnement', (req, res) => {
    const { salarieId } = exigerActeur(res, 'SALARIE')
    push.desabonner(salarieId, z.object({ endpoint }).parse(req.body).endpoint)
    res.status(204).end()
  })

  return r
}
