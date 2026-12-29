import { Router, type Response } from 'express'
import { z } from 'zod'
import {
  acteurOptionnel, effacerSession, exigerActeur, exigerRole, lireJetonSession, poserSession,
} from './middleware.ts'
import type { AuthService } from './service.ts'

const id = z.number().int().positive()
const params = z.object({ id: z.coerce.number().int().positive() })
const identifiant = z.string().trim().min(3).max(50)
const secret = z.string().min(1).max(128)

const corpsConnexion = z.object({ identifiant, motDePasse: secret })
const corpsPin = z.object({ salarieId: id, pin: z.string().regex(/^\d{6}$/) })
const corpsMotDePasse = z.object({ ancien: secret, nouveau: z.string().min(12).max(128) })
const corpsCompte = z.object({ identifiant, role: z.enum(['ADMIN', 'RH']) })
const corpsBorne = z.object({ nom: z.string().trim().min(1).max(50), siteId: id })

function borneAppelante(res: Response): number | null {
  const acteur = acteurOptionnel(res)
  return acteur?.role === 'BORNE' ? acteur.borneId : null
}

/** Seules routes accessibles sans être connecté. */
export function routesConnexion(service: AuthService): Router {
  const r = Router()

  r.post('/connexion', async (req, res) => {
    const corps = corpsConnexion.parse(req.body)
    poserSession(res, await service.connecterCompte(corps.identifiant, corps.motDePasse, borneAppelante(res)))
    res.status(204).end()
  })

  r.post('/pin', async (req, res) => {
    const corps = corpsPin.parse(req.body)
    poserSession(res, await service.connecterSalarie(corps.salarieId, corps.pin, borneAppelante(res)))
    res.status(204).end()
  })

  return r
}

export function routesAuth(service: AuthService): Router {
  const r = Router()
  const admin = exigerRole('ADMIN')

  r.get('/moi', (_req, res) => {
    res.json(exigerActeur(res))
  })

  r.post('/deconnexion', (req, res) => {
    const jeton = lireJetonSession(req)
    if (jeton) service.deconnecter(jeton)
    effacerSession(res)
    res.status(204).end()
  })

  r.put('/mot-de-passe', async (req, res) => {
    const compte = exigerActeur(res, 'ADMIN', 'RH')
    const corps = corpsMotDePasse.parse(req.body)
    poserSession(res, await service.changerMotDePasse(compte, corps.ancien, corps.nouveau))
    res.status(204).end()
  })

  r.put('/salaries/:id/pin', exigerRole('ADMIN', 'RH'), async (req, res) => {
    res.json({ pin: await service.attribuerPin(params.parse(req.params).id) })
  })

  r.get('/comptes', admin, (_req, res) => {
    res.json(service.comptes())
  })

  r.post('/comptes', admin, async (req, res) => {
    const corps = corpsCompte.parse(req.body)
    res.status(201).json(await service.creerCompte(corps.role, corps.identifiant))
  })

  r.delete('/comptes/:id', (req, res) => {
    const { accesId } = exigerActeur(res, 'ADMIN')
    service.desactiverCompte(params.parse(req.params).id, accesId)
    res.status(204).end()
  })

  r.get('/bornes', admin, (_req, res) => {
    res.json(service.listerBornes())
  })

  r.post('/bornes', admin, (req, res) => {
    const corps = corpsBorne.parse(req.body)
    res.status(201).json(service.creerBorne(corps.nom, corps.siteId))
  })

  r.delete('/bornes/:id', admin, (req, res) => {
    service.revoquerBorne(params.parse(req.params).id)
    res.status(204).end()
  })

  return r
}
