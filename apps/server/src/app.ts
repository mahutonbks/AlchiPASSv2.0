import express, { type ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'
import type { Db } from './core/db.ts'
import { ErreurHttp } from './core/erreurs.ts'
import { exigerRole, identifier } from './modules/auth/middleware.ts'
import { routesAuth, routesConnexion } from './modules/auth/routes.ts'
import { creerAuthService } from './modules/auth/service.ts'
import { routesCasques } from './modules/casques/routes.ts'
import { creerCasquesService } from './modules/casques/service.ts'
import { routesPlanning } from './modules/planning/routes.ts'
import { creerPlanningService } from './modules/planning/service.ts'
import { routesPointages } from './modules/pointages/routes.ts'
import { creerPointagesService } from './modules/pointages/service.ts'
import { routesSalaries, routesSites } from './modules/salaries/routes.ts'
import { creerSalariesService } from './modules/salaries/service.ts'
import { routesSignalements } from './modules/signalements/routes.ts'
import { creerSignalementsService } from './modules/signalements/service.ts'

const gererErreur: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err)
  if (err instanceof ErreurHttp) {
    res.status(err.status).json({ erreur: err.message })
    return
  }
  const status = err instanceof ZodError ? 400 : err?.status
  if (status >= 400 && status < 500) {
    res.status(status).json({ erreur: 'Requête invalide' })
    return
  }
  console.error(err)
  res.status(500).json({ erreur: 'Erreur interne' })
}

export function creerApp(db: Db) {
  const auth = creerAuthService(db)
  const salaries = creerSalariesService(db)
  const pointages = creerPointagesService(db)
  const casques = creerCasquesService(db, { auth, salaries, pointages })
  const app = express()
  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    })
    next()
  })
  app.use(express.json({ limit: '100kb' }))

  app.get('/api/sante', (_req, res) => {
    db.prepare('SELECT 1').get()
    res.json({ ok: true })
  })

  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  }, identifier(auth))
  app.use('/api/auth', routesConnexion(auth))

  // Tout ce qui suit exige d'être connecté : monter les nouveaux modules ici.
  app.use('/api', exigerRole())
  app.use('/api/auth', routesAuth(auth))
  app.use('/api/sites', routesSites(salaries))
  app.use('/api/salaries', routesSalaries(salaries))
  app.use('/api/pointages', routesPointages(pointages))
  app.use('/api/casques', routesCasques(casques))
  app.use('/api/planning', routesPlanning(creerPlanningService(db)))
  app.use('/api/signalements', routesSignalements(creerSignalementsService(db)))

  app.use((_req, res) => {
    res.status(404).json({ erreur: 'Introuvable' })
  })
  app.use(gererErreur)
  return app
}
