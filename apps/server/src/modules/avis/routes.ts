import { Router } from 'express'
import { z } from 'zod'
import { periode } from '../../core/periode.ts'
import { exigerActeur, exigerRole } from '../auth/middleware.ts'
import type { AvisService } from './service.ts'

const corpsAvis = z.object({
  note: z.number().int().min(1).max(5),
  commentaire: z.string().trim().max(500).default(''),
})

export function routesAvis(service: AvisService): Router {
  const r = Router()

  r.post('/moi', (req, res) => {
    const { salarieId } = exigerActeur(res, 'SALARIE')
    const { note, commentaire } = corpsAvis.parse(req.body)
    res.status(201).json(service.donner(salarieId, note, commentaire))
  })
  r.get('/', exigerRole('ADMIN', 'RH'), (req, res) => {
    res.json(service.lister(periode.parse(req.query)))
  })

  return r
}
