import { Router } from 'express'
import { z } from 'zod'
import { exigerActeur, exigerRole } from '../auth/middleware.ts'
import type { SignalementsService } from './service.ts'

const params = z.object({ id: z.coerce.number().int().positive() })
const filtre = z.object({ etat: z.enum(['EN_COURS', 'TRAITE']).default('EN_COURS') })
const corpsSignalement = z.object({
  equipements: z.object({ gilet: z.boolean(), bottes: z.boolean(), casque: z.boolean() })
    .refine((e) => e.gilet || e.bottes || e.casque),
  details: z.string().trim().max(500).default(''),
})
const corpsPourSalarie = corpsSignalement.extend({ salarieId: z.number().int().positive() })

export function routesSignalements(service: SignalementsService): Router {
  const r = Router()

  r.get('/moi', (_req, res) => {
    res.json(service.duSalarie(exigerActeur(res, 'SALARIE').salarieId))
  })
  r.post('/moi', (req, res) => {
    const { salarieId, accesId } = exigerActeur(res, 'SALARIE')
    const { equipements, details } = corpsSignalement.parse(req.body)
    res.status(201).json({ id: service.creer(salarieId, equipements, details, accesId) })
  })

  r.use(exigerRole('ADMIN', 'RH'))

  r.get('/', (req, res) => {
    res.json(service.parEtat(filtre.parse(req.query).etat === 'TRAITE'))
  })
  r.post('/', (req, res) => {
    const { accesId } = exigerActeur(res, 'ADMIN', 'RH')
    const { salarieId, equipements, details } = corpsPourSalarie.parse(req.body)
    res.status(201).json({ id: service.creer(salarieId, equipements, details, accesId) })
  })
  r.post('/:id/traiter', (req, res) => {
    const { accesId } = exigerActeur(res, 'ADMIN', 'RH')
    service.traiter(params.parse(req.params).id, accesId)
    res.status(204).end()
  })

  return r
}
