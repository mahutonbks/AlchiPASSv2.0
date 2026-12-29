import { Router } from 'express'
import { z } from 'zod'
import { exigerActeur, exigerRole } from '../auth/middleware.ts'
import type { SalariesService } from './service.ts'

const params = z.object({ id: z.coerce.number().int().positive() })
const nom = z.string().trim().min(1).max(80)
const corpsSite = z.object({ nom })
const corpsSalarie = z.object({
  nom,
  prenom: nom,
  fonction: z.enum(['OPERATEUR', 'COLLECTEUR']),
  siteId: z.number().int().positive(),
  heuresHebdo: z.number().int().min(1).max(48),
  actif: z.boolean(),
})
const corpsNouveauSalarie = corpsSalarie.omit({ actif: true })

export function routesSites(service: SalariesService): Router {
  const r = Router()
  const admin = exigerRole('ADMIN')

  r.get('/', exigerRole('ADMIN', 'RH'), (_req, res) => {
    res.json(service.sites())
  })
  r.post('/', admin, (req, res) => {
    res.status(201).json(service.creerSite(corpsSite.parse(req.body).nom))
  })
  r.put('/:id', admin, (req, res) => {
    res.json(service.renommerSite(params.parse(req.params).id, corpsSite.parse(req.body).nom))
  })
  return r
}

export function routesSalaries(service: SalariesService): Router {
  const r = Router()
  r.get('/moi', (_req, res) => {
    res.json(service.profil(exigerActeur(res, 'SALARIE').salarieId))
  })

  r.use(exigerRole('ADMIN', 'RH'))

  r.get('/', (_req, res) => {
    res.json(service.salaries())
  })
  r.post('/', (req, res) => {
    res.status(201).json(service.creer({ ...corpsNouveauSalarie.parse(req.body), actif: true }))
  })
  r.put('/:id', (req, res) => {
    res.json(service.modifier(params.parse(req.params).id, corpsSalarie.parse(req.body)))
  })
  return r
}
