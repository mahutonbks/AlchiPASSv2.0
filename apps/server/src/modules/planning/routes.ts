import { Router } from 'express'
import { z } from 'zod'
import { periode } from '../../core/periode.ts'
import { exigerActeur, exigerRole } from '../auth/middleware.ts'
import type { PlanningService } from './service.ts'

const id = z.coerce.number().int().positive()
const heure = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const lundi = z.iso.date().refine((jour) => new Date(`${jour}T00:00:00Z`).getUTCDay() === 1)
const horairesDistincts = (h: { debut: string; fin: string }) => h.debut !== h.fin

const creneau = z.union([
  z.object({ nature: z.literal('TRAVAIL'), debut: heure, fin: heure }).refine(horairesDistincts),
  z.object({ nature: z.enum(['CONGE', 'ABSENCE']) }),
])
const paramsPause = z.object({ id })
const paramsSemaine = z.object({ salarieId: id, lundi })
const corpsSemaine = z.object({ jours: z.array(creneau.nullable()).length(7) })
const corpsCopie = z.object({ de: lundi, vers: lundi }).refine((c) => c.de !== c.vers)
const corpsPause = z.object({ libelle: z.string().trim().min(1).max(50), debut: heure, fin: heure })
  .refine(horairesDistincts)

export function routesPlanning(service: PlanningService): Router {
  const r = Router()

  r.get('/moi', (req, res) => {
    const { salarieId } = exigerActeur(res, 'SALARIE')
    res.json(service.duSalarie(salarieId, periode.parse(req.query)))
  })
  r.get('/pauses', (_req, res) => {
    res.json(service.pauses())
  })

  r.use(exigerRole('ADMIN', 'RH'))

  r.get('/', (req, res) => {
    res.json(service.tous(periode.parse(req.query)))
  })
  // Avant /:salarieId/:lundi, qui la masquerait.
  r.get('/ecarts', (req, res) => {
    res.json(service.ecarts(periode.parse(req.query)))
  })
  r.put('/pauses/:id', (req, res) => {
    res.json(service.modifierPause(paramsPause.parse(req.params).id, corpsPause.parse(req.body)))
  })
  r.put('/:salarieId/:lundi', (req, res) => {
    const semaine = paramsSemaine.parse(req.params)
    res.json(service.definirSemaine(semaine.salarieId, semaine.lundi, corpsSemaine.parse(req.body).jours))
  })
  r.post('/copier', (req, res) => {
    const { de, vers } = corpsCopie.parse(req.body)
    res.json({ joursCopies: service.copierSemaine(de, vers) })
  })

  r.post('/pauses', (req, res) => {
    res.status(201).json(service.creerPause(corpsPause.parse(req.body)))
  })
  r.delete('/pauses/:id', (req, res) => {
    service.supprimerPause(paramsPause.parse(req.params).id)
    res.status(204).end()
  })

  return r
}
