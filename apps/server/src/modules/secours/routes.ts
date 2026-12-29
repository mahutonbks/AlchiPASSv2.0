import { Router } from 'express'
import { z } from 'zod'
import { uid } from '../casques/routes.ts'
import { exigerActeur, exigerRole } from '../auth/middleware.ts'
import { epi } from '../pointages/routes.ts'
import type { SecoursService } from './service.ts'

const PANNE_MAX = 31 * 24 * 3_600_000
const params = z.object({ id: z.coerce.number().int().positive() })
const envoi = z.object({ cle: z.uuid(), ilYaMs: z.number().int().min(0).max(PANNE_MAX) })
const corpsSecours = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['ARRIVEE', 'FIN_PAUSE']), epi, uid, envoi }),
  z.object({ type: z.enum(['DEBUT_PAUSE', 'DEPART']), uid, envoi }),
])

export function routesSecours(service: SecoursService): Router {
  const r = Router()

  r.post('/', (req, res) => {
    const { borneId, siteId } = exigerActeur(res, 'BORNE')
    const { uid, envoi, ...demande } = corpsSecours.parse(req.body)
    res.status(201).json(service.recevoir({ borneId, siteId }, uid, demande, envoi))
  })
  r.get('/', exigerRole('ADMIN', 'RH'), (_req, res) => {
    res.json(service.aVerifier())
  })
  r.post('/:id/verifier', (req, res) => {
    const { accesId } = exigerActeur(res, 'ADMIN', 'RH')
    service.verifier(params.parse(req.params).id, accesId)
    res.status(204).end()
  })

  return r
}
