import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { creerApp } from '../../app.ts'
import { migrer, ouvrirDb } from '../../core/db.ts'
import { creerAuthService } from '../auth/service.ts'

test('sites et salariés : gestion, droits et validation', async (t) => {
  const db = ouvrirDb(':memory:')
  migrer(db)
  const auth = creerAuthService(db)
  const serveur = await new Promise<Server>((ok) => {
    const s: Server = creerApp(db).listen(0, '127.0.0.1', () => ok(s))
  })
  t.after(() => { serveur.close() })
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/api`
  const appel = async (jeton: string, methode: string, chemin: string, corps?: unknown) => {
    const res = await fetch(base + chemin, {
      method: methode,
      headers: { Cookie: `__Host-session=${jeton}`, 'Content-Type': 'application/json' },
      body: corps === undefined ? null : JSON.stringify(corps),
    })
    return { status: res.status, json: await res.json() }
  }
  const session = async (role: 'ADMIN' | 'RH', nom: string) =>
    (await auth.connecterCompte(nom, (await auth.creerCompte(role, nom)).motDePasse)).jeton
  const [admin, rh] = await Promise.all([session('ADMIN', 'chef'), session('RH', 'paie')])

  await t.test('sites', async () => {
    assert.equal((await appel('', 'GET', '/sites')).status, 401)
    assert.equal((await appel(rh, 'POST', '/sites', { nom: 'Nord' })).status, 403)
    assert.deepEqual(await appel(admin, 'POST', '/sites', { nom: ' Nord ' }), { status: 201, json: { id: 1, nom: 'Nord' } })
    assert.equal((await appel(admin, 'POST', '/sites', { nom: 'Nord' })).status, 409)
    assert.equal((await appel(admin, 'PUT', '/sites/1', { nom: 'Sud' })).status, 200)
    assert.equal((await appel(admin, 'PUT', '/sites/9', { nom: 'Est' })).status, 404)
    assert.deepEqual((await appel(rh, 'GET', '/sites')).json, [{ id: 1, nom: 'Sud' }])
  })

  await t.test('salariés', async () => {
    const donnees = { nom: 'Un', prenom: 'A', fonction: 'COLLECTEUR', siteId: 1, heuresHebdo: 35 }
    const cree = await appel(rh, 'POST', '/salaries', donnees)
    assert.deepEqual(cree, { status: 201, json: { id: 1, ...donnees, actif: true } })
    assert.equal((await appel(rh, 'POST', '/salaries', { ...donnees, siteId: 9 })).status, 404)
    assert.equal((await appel(rh, 'POST', '/salaries', { ...donnees, heuresHebdo: 60 })).status, 400)

    const { jeton } = await auth.connecterSalarie(1, await auth.attribuerPin(1), null)
    assert.equal((await appel(jeton, 'GET', '/salaries')).status, 403)
    assert.equal((await appel(jeton, 'GET', '/auth/moi')).status, 200)
    assert.equal((await appel(rh, 'PUT', '/salaries/1', { ...donnees, actif: false })).status, 200)
    assert.equal((await appel(jeton, 'GET', '/auth/moi')).status, 401)
    assert.equal((await appel(rh, 'PUT', '/salaries/9', { ...donnees, actif: true })).status, 404)
    assert.equal((await appel(rh, 'GET', '/salaries')).json[0].actif, false)
  })
})
