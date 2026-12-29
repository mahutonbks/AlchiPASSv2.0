import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { creerApp } from '../../app.ts'
import { migrer, ouvrirDb } from '../../core/db.ts'
import { creerAuthService } from '../auth/service.ts'

const db = ouvrirDb(':memory:')
const LUNDI = '2026-03-09'
const SUIVANT = '2026-03-16'
const POSTE = { nature: 'TRAVAIL', debut: '08:00', fin: '15:30' }
const NUIT = { nature: 'TRAVAIL', debut: '22:00', fin: '06:00' }
const CONGE = { nature: 'CONGE' }

let serveur: Server
let rh: string
let salarie: string

async function appel(jeton: string, methode: string, chemin: string, corps?: unknown) {
  const { port } = serveur.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}/api${chemin}`, {
    method: methode,
    headers: { Cookie: `__Host-session=${jeton}`, 'Content-Type': 'application/json' },
    body: corps === undefined ? null : JSON.stringify(corps),
  })
  const texte = await res.text()
  return { status: res.status, json: texte ? JSON.parse(texte) : undefined }
}
const lire = async (du: string, au: string) =>
  (await appel(rh, 'GET', `/planning?du=${du}&au=${au}`)).json
    .map((j: { salarieId: number; jour: string; nature: string }) => `${j.salarieId} ${j.jour} ${j.nature}`)

before(async () => {
  migrer(db)
  db.exec(`
    INSERT INTO sites (id, nom) VALUES (1, 'Site A');
    INSERT INTO salaries (id, nom, prenom, fonction, site_id) VALUES
      (1, 'Un', 'A', 'COLLECTEUR', 1), (2, 'Deux', 'B', 'OPERATEUR', 1);`)
  const auth = creerAuthService(db)
  rh = (await auth.connecterCompte('paie', (await auth.creerCompte('RH', 'paie')).motDePasse)).jeton
  salarie = (await auth.connecterSalarie(1, await auth.attribuerPin(1), null)).jeton
  await new Promise<void>((ok) => { serveur = creerApp(db).listen(0, '127.0.0.1', () => ok()) })
})
after(() => { serveur.close() })

test('planning : saisie, remplacement et copie d’une semaine', async () => {
  const semaine = (...jours: unknown[]) => ({ jours: [...jours, ...Array(7 - jours.length).fill(null)] })
  assert.equal((await appel(rh, 'PUT', `/planning/1/${LUNDI}`, semaine(POSTE, NUIT, CONGE, POSTE))).status, 200)
  assert.equal((await appel(rh, 'PUT', `/planning/2/${LUNDI}`, semaine(POSTE))).status, 200)
  assert.equal((await appel(rh, 'PUT', `/planning/1/${LUNDI}`, semaine(POSTE, NUIT, CONGE))).status, 200)
  assert.deepEqual(await lire(LUNDI, '2026-03-15'), [
    '1 2026-03-09 TRAVAIL', '1 2026-03-10 TRAVAIL', '1 2026-03-11 CONGE', '2 2026-03-09 TRAVAIL',
  ])

  await appel(rh, 'PUT', `/planning/1/${SUIVANT}`, semaine(CONGE))
  db.exec('UPDATE salaries SET actif = 0 WHERE id = 2')
  assert.deepEqual((await appel(rh, 'POST', '/planning/copier', { de: LUNDI, vers: SUIVANT })).json, { joursCopies: 1 })
  assert.deepEqual(await lire(SUIVANT, '2026-03-22'), ['1 2026-03-16 CONGE', '1 2026-03-17 TRAVAIL'])
  assert.equal((await lire(LUNDI, '2026-03-15')).length, 4)

  const { json } = await appel(salarie, 'GET', `/planning/moi?du=${LUNDI}&au=${LUNDI}`)
  assert.deepEqual(json, [{ salarieId: 1, jour: LUNDI, ...POSTE }])
})

test('planning : droits et validation', async () => {
  const vide = { jours: Array(7).fill(null) }
  const avec = (jour: unknown) => ({ jours: [jour, ...Array(6).fill(null)] })
  assert.equal((await appel(salarie, 'PUT', `/planning/1/${LUNDI}`, vide)).status, 403)
  assert.equal((await appel(salarie, 'GET', `/planning?du=${LUNDI}&au=${LUNDI}`)).status, 403)
  const jour = `du=${LUNDI}&au=${LUNDI}`
  for (const chemin of [`/planning/ecarts?${jour}`, `/avis?${jour}`, '/pointages/presence']) {
    assert.equal((await appel(salarie, 'GET', chemin)).status, 403, chemin)
    assert.equal((await appel(rh, 'GET', chemin)).status, 200, chemin)
  }
  assert.deepEqual((await appel(salarie, 'GET', '/notifications/moi')).json, [])
  assert.deepEqual((await appel(salarie, 'GET', '/salaries/moi')).json, { id: 1, prenom: 'A', nom: 'Un', site: 'Site A' })
  const abonner = async (endpoint: string) =>
    (await appel(salarie, 'PUT', '/notifications/push/abonnement', { endpoint, keys: { p256dh: 'p', auth: 'a' } })).status
  assert.equal(await abonner('https://fcm.googleapis.com/fcm/send/x'), 204)
  assert.equal(await abonner('https://web.push.apple.com/x'), 204)
  for (const url of [
    'http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.exemple.fr/x',
    'https://fcm.googleapis.com:8443/x', 'https://fcm.googleapis.com@exemple.fr/x',
  ]) assert.equal(await abonner(url), 400, url)
  assert.equal((await appel(salarie, 'POST', '/avis/moi', { note: 6 })).status, 400)
  assert.equal((await appel(salarie, 'POST', '/avis/moi', { note: 5 })).status, 409)
  assert.equal((await appel(rh, 'PUT', '/planning/1/2026-03-10', vide)).status, 400)
  assert.equal((await appel(rh, 'PUT', `/planning/99/${LUNDI}`, avec(POSTE))).status, 404)
  for (const jour of [{ ...POSTE, fin: '08:00' }, { ...POSTE, fin: '24:00' }, { nature: 'TRAVAIL' }]) {
    assert.equal((await appel(rh, 'PUT', `/planning/1/${LUNDI}`, avec(jour))).status, 400)
  }
  assert.equal((await appel(rh, 'POST', '/planning/copier', { de: LUNDI, vers: LUNDI })).status, 400)
})

test('pauses collectives', async () => {
  const pauses = async () => (await appel(salarie, 'GET', '/planning/pauses')).json
  assert.equal((await pauses()).length, 2)
  const corps = { libelle: 'Goûter', debut: '16:00', fin: '16:10' }
  assert.equal((await appel(salarie, 'POST', '/planning/pauses', corps)).status, 403)
  const { id } = (await appel(rh, 'POST', '/planning/pauses', corps)).json
  const modifiee = await appel(rh, 'PUT', `/planning/pauses/${id}`, { ...corps, fin: '16:15' })
  assert.deepEqual(modifiee, { status: 200, json: { id, ...corps, fin: '16:15' } })
  assert.equal((await appel(rh, 'DELETE', `/planning/pauses/${id}`)).status, 204)
  assert.equal((await appel(rh, 'DELETE', `/planning/pauses/${id}`)).status, 404)
  assert.equal((await pauses()).length, 2)
})
