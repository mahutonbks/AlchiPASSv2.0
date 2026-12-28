import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { creerApp } from './app.ts'
import { migrer, ouvrirDb } from './core/db.ts'

const db = ouvrirDb(':memory:')
let serveur: Server
let base: string

before(async () => {
  migrer(db)
  await new Promise<void>((ok) => { serveur = creerApp(db).listen(0, '127.0.0.1', () => ok()) })
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`
})
after(() => { serveur.close() })

test('sante répond avec les en-têtes de sécurité', async () => {
  const res = await fetch(`${base}/api/sante`)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
  assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'self'/)
  assert.equal(res.headers.get('x-powered-by'), null)
})

test('sans connexion, toute route API est refusée, même inconnue', async () => {
  assert.equal((await fetch(`${base}/api/inconnue`)).status, 401)
  assert.equal((await fetch(`${base}/inconnue`)).status, 404)
})

test('un JSON invalide renvoie 400 sans détail interne', async () => {
  const res = await fetch(`${base}/api/sante`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  })
  assert.equal(res.status, 400)
  assert.deepEqual(await res.json(), { erreur: 'Requête invalide' })
})
