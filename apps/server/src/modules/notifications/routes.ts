import { Router } from 'express'
import { z } from 'zod'
import { exigerActeur } from '../auth/middleware.ts'
import type { NotificationsService } from './service.ts'

const params = z.object({ id: z.coerce.number().int().positive() })

export function routesNotifications(service: NotificationsService): Router {
  const r = Router()

  r.get('/moi', (_req, res) => {
    res.json(service.enCours(exigerActeur(res, 'SALARIE').salarieId))
  })
  r.post('/moi/:id/lire', (req, res) => {
    service.lire(params.parse(req.params).id, exigerActeur(res, 'SALARIE').salarieId)
    res.status(204).end()
  })

  return r
}
