import { Router } from 'express'
import { z } from 'zod'
import { champsPeriode, periode, periodeValide } from '../../core/periode.ts'
import { exigerActeur, exigerRole } from '../auth/middleware.ts'
import type { SalariesService } from '../salaries/service.ts'
import { DUREE_MAX_POSTE, TYPES } from './postes.ts'
import type { PointagesService } from './service.ts'

const type = z.enum(TYPES)
const id = z.number().int().positive()

const periodeSalarie = z.object({ ...champsPeriode, salarieId: z.coerce.number().int().positive() })
  .refine(periodeValide)

export const epi = z.object({ gilet: z.boolean(), bottes: z.boolean(), casque: z.boolean() })
const envoi = z.object({ cle: z.uuid(), ilYaMs: z.number().int().min(0).max(DUREE_MAX_POSTE) }).optional()
const corpsPointage = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['ARRIVEE', 'FIN_PAUSE']), epi, envoi }),
  z.object({ type: z.enum(['DEBUT_PAUSE', 'DEPART']), envoi }),
])
const corpsCorrection = z.object({
  salarieId: id,
  motif: z.string().trim().min(3).max(500),
  annule: z.object({ source: z.enum(['POINTAGE', 'CORRECTION']), id }).optional(),
  ajout: z.object({
    type,
    horodatage: z.iso.datetime({ offset: true }).transform((d) => Date.parse(d)),
  }).optional(),
}).refine((c) => c.annule || c.ajout)

export function routesPointages(service: PointagesService, salaries: Pick<SalariesService, 'salaries'>): Router {
  const r = Router()
  const gestion = exigerRole('ADMIN', 'RH')

  r.post('/', (req, res) => {
    const salarie = exigerActeur(res, 'SALARIE')
    const { envoi, ...demande } = corpsPointage.parse(req.body)
    res.status(201).json(service.pointer(salarie, demande, envoi))
  })

  r.get('/possibles', (_req, res) => {
    res.json(service.possibles(exigerActeur(res, 'SALARIE')))
  })

  r.get('/moi', (req, res) => {
    const { salarieId } = exigerActeur(res, 'SALARIE')
    res.json(service.postes(salarieId, periode.parse(req.query)))
  })

  r.get('/', gestion, (req, res) => {
    const { salarieId, ...dates } = periodeSalarie.parse(req.query)
    res.json(service.postes(salarieId, dates))
  })

  r.get('/presence', gestion, (_req, res) => {
    res.json(salaries.salaries().filter((s) => s.actif).map(({ id }) => ({ salarieId: id, etat: service.etat(id) })))
  })

  r.get('/epi-manquants', gestion, (req, res) => {
    res.json(service.epiManquants(periode.parse(req.query)))
  })

  r.get('/corrections', gestion, (req, res) => {
    const { salarieId, ...dates } = periodeSalarie.parse(req.query)
    res.json(service.corrections(salarieId, dates))
  })

  r.post('/corrections', (req, res) => {
    const { accesId } = exigerActeur(res, 'ADMIN', 'RH')
    res.status(201).json({ id: service.corriger(corpsCorrection.parse(req.body), accesId) })
  })

  return r
}
