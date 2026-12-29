import { Router } from 'express'
import { z } from 'zod'
import { exigerRole } from '../auth/middleware.ts'
import type { CasquesService } from './service.ts'

const id = z.number().int().positive()
const params = z.object({ id: z.coerce.number().int().positive() })
const jour = z.iso.date().optional()
// Les puces ont un identifiant de 4, 7 ou 10 octets.
export const uid = z.string().trim().toUpperCase().regex(/^(?:[0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/)

const corpsCasque = z.object({
  numero: z.string().trim().min(1).max(20),
  uid,
  etat: z.enum(['ACTIF', 'DEFECTUEUX', 'INACTIF']),
})
const corpsNouveauCasque = corpsCasque.omit({ etat: true })
const corpsBadge = z.object({ uid, accesId: id })
const corpsAttribution = z.object({ casqueId: id, salarieId: id, jour })

export function routesCasques(service: CasquesService): Router {
  const r = Router()

  r.post('/identifier', exigerRole('BORNE'), (req, res) => {
    res.json(service.identifier(z.object({ uid }).parse(req.body).uid))
  })

  r.use(exigerRole('ADMIN', 'RH'))

  r.get('/', (_req, res) => {
    res.json(service.casques())
  })
  r.post('/', (req, res) => {
    res.status(201).json(service.creer({ ...corpsNouveauCasque.parse(req.body), etat: 'ACTIF' }))
  })
  r.put('/:id', (req, res) => {
    res.json(service.modifier(params.parse(req.params).id, corpsCasque.parse(req.body)))
  })

  const admin = exigerRole('ADMIN')
  r.get('/badges', admin, (_req, res) => {
    res.json(service.badges())
  })
  r.post('/badges', admin, (req, res) => {
    const corps = corpsBadge.parse(req.body)
    res.status(201).json(service.creerBadge(corps.uid, corps.accesId))
  })
  r.delete('/badges/:id', admin, (req, res) => {
    service.supprimerBadge(params.parse(req.params).id)
    res.status(204).end()
  })

  r.get('/attributions', (req, res) => {
    res.json(service.attributions(z.object({ jour }).parse(req.query).jour))
  })
  r.post('/attributions', (req, res) => {
    const corps = corpsAttribution.parse(req.body)
    res.status(201).json(service.attribuer(corps.casqueId, corps.salarieId, corps.jour))
  })
  r.delete('/attributions/:id', (req, res) => {
    service.retirer(params.parse(req.params).id)
    res.status(204).end()
  })

  return r
}
