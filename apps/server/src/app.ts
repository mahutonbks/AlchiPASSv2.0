import express, { type ErrorRequestHandler } from 'express'
import path from 'node:path'
import { ZodError } from 'zod'
import type { Db } from './core/db.ts'
import { ErreurHttp } from './core/erreurs.ts'
import { exigerRole, identifier } from './modules/auth/middleware.ts'
import { routesAuth, routesConnexion } from './modules/auth/routes.ts'
import { routesAvis } from './modules/avis/routes.ts'
import { routesCasques } from './modules/casques/routes.ts'
import { routesNotifications } from './modules/notifications/routes.ts'
import { routesPlanning } from './modules/planning/routes.ts'
import { routesPointages } from './modules/pointages/routes.ts'
import { routesSalaries, routesSites } from './modules/salaries/routes.ts'
import { routesSignalements } from './modules/signalements/routes.ts'
import { creerServices, type Services } from './services.ts'

// Produit par npm run build.
const interfaceWeb = (nom: string) => express.static(path.join(import.meta.dirname, '..', '..', nom, 'dist'))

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

export function creerApp(db: Db, services: Services = creerServices(db)) {
  const { auth, salaries, pointages, casques, planning, signalements, avis, notifications, push } = services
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
  app.use('/api/pointages', routesPointages(pointages, salaries))
  app.use('/api/casques', routesCasques(casques))
  app.use('/api/planning', routesPlanning(planning))
  app.use('/api/signalements', routesSignalements(signalements))
  app.use('/api/avis', routesAvis(avis))
  app.use('/api/notifications', routesNotifications(notifications, push))

  app.use('/admin', interfaceWeb('admin'))
  app.use('/mobile', interfaceWeb('mobile'))
  app.use('/kiosque', interfaceWeb('kiosque'))

  app.use((_req, res) => {
    res.status(404).json({ erreur: 'Introuvable' })
  })
  app.use(gererErreur)
  return app
}
