import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import { creerApp } from '../../app.ts'
import { migrer, ouvrirDb, type Db } from '../../core/db.ts'
import { creerAuthService } from './service.ts'

const COLLECTEUR = 1
const OPERATEUR = 2

let db: Db
let appCourante: ReturnType<typeof creerApp>
let serveur: Server
let base: string
let mdpAdmin: string

type Options = { corps?: unknown; cookie?: string; borne?: string }

async function appel(methode: string, chemin: string, { corps, cookie, borne }: Options = {}) {
  const headers: Record<string, string> = {}
  if (corps !== undefined) headers['Content-Type'] = 'application/json'
  if (cookie) headers.Cookie = cookie
  if (borne) headers.Authorization = `Bearer ${borne}`
  const res = await fetch(`${base}/api/auth${chemin}`, {
    method: methode, headers, body: corps === undefined ? null : JSON.stringify(corps),
  })
  const texte = await res.text()
  const enteteCookie = res.headers.get('set-cookie') ?? ''
  return {
    status: res.status,
    json: texte ? JSON.parse(texte) : undefined,
    enteteCookie,
    cookie: enteteCookie.split(';')[0] ?? '',
  }
}

const connecter = (identifiant: string, motDePasse: string) =>
  appel('POST', '/connexion', { corps: { identifiant, motDePasse } })
const parPin = (salarieId: number, pin: string, borne?: string) =>
  appel('POST', '/pin', { corps: { salarieId, pin }, ...(borne && { borne }) })
const cookieAdmin = async () => (await connecter('chef', mdpAdmin)).cookie
const autrePin = (pin: string) => (pin === '000000' ? '000001' : '000000')

async function preparerBorne() {
  const cookie = await cookieAdmin()
  const { json } = await appel('POST', '/bornes', { cookie, corps: { nom: 'Entrée', siteId: 1 } })
  return { cookie, ...(json as { id: number; jeton: string }) }
}

beforeEach(async () => {
  db = ouvrirDb(':memory:')
  migrer(db)
  db.exec(`
    INSERT INTO sites (id, nom) VALUES (1, 'Site A');
    INSERT INTO salaries (id, nom, prenom, fonction, site_id) VALUES
      (${COLLECTEUR}, 'Un', 'A', 'COLLECTEUR', 1), (${OPERATEUR}, 'Deux', 'B', 'OPERATEUR', 1);`)
  mdpAdmin = await creerAuthService(db).creerOuReinitialiserAdmin('chef')
  appCourante = creerApp(db)
})

before(async () => {
  serveur = createServer((req, res) => appCourante(req, res))
  await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', () => ok()))
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`
})
after(() => { serveur.close() })

test('connexion, identité puis déconnexion', async () => {
  const { status, cookie, enteteCookie } = await connecter('CHEF', mdpAdmin)
  assert.equal(status, 204)
  for (const attribut of ['__Host-session=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) {
    assert.ok(enteteCookie.includes(attribut), attribut)
  }
  assert.equal((await appel('GET', '/moi', { cookie })).json.role, 'ADMIN')
  assert.equal((await appel('POST', '/deconnexion', { cookie })).status, 204)
  assert.equal((await appel('GET', '/moi', { cookie })).status, 401)
})

test('compte inconnu et mauvais mot de passe donnent la même réponse', async () => {
  const inconnu = await connecter('personne', 'faux')
  const faux = await connecter('chef', 'faux')
  assert.equal(inconnu.status, 401)
  assert.deepEqual([faux.status, faux.json], [inconnu.status, inconnu.json])
})

test('bloque après cinq échecs, même simultanés, puis débloque à échéance', async () => {
  await Promise.all(Array.from({ length: 8 }, () => connecter('chef', 'faux')))
  const { echecs } = db.prepare('SELECT echecs FROM acces').get() as { echecs: number }
  assert.equal(echecs, 5)
  assert.equal((await connecter('chef', mdpAdmin)).status, 401)
  db.exec('UPDATE acces SET bloque_jusqua = 1')
  assert.equal((await connecter('chef', mdpAdmin)).status, 204)
})

test('une session expirée est refusée', async () => {
  const cookie = await cookieAdmin()
  db.exec('UPDATE sessions SET expire_le = 1')
  assert.equal((await appel('GET', '/moi', { cookie })).status, 401)
})

test('ni jeton ni secret en clair dans la base', async () => {
  const { jeton, cookie } = await preparerBorne()
  const contenu = JSON.stringify(['acces', 'sessions', 'bornes'].map((t) => db.prepare(`SELECT * FROM ${t}`).all()))
  for (const clair of [jeton, mdpAdmin, cookie.split('=')[1]!]) assert.ok(!contenu.includes(clair))
})

test('à distance, le PIN ne connecte que les collecteurs', async () => {
  const service = creerAuthService(db)
  const { cookie, status } = await parPin(COLLECTEUR, await service.attribuerPin(COLLECTEUR))
  assert.equal(status, 204)
  const { json } = await appel('GET', '/moi', { cookie })
  assert.deepEqual([json.role, json.salarieId, json.borneId], ['SALARIE', COLLECTEUR, null])
  assert.equal((await parPin(OPERATEUR, await service.attribuerPin(OPERATEUR))).status, 401)
})

test('sur une borne, tout salarié se connecte ; la révoquer coupe tout', async () => {
  const { cookie: admin, id, jeton } = await preparerBorne()
  const { pin } = (await appel('PUT', `/salaries/${OPERATEUR}/pin`, { cookie: admin })).json
  const { status, cookie } = await parPin(OPERATEUR, pin, jeton)
  assert.equal(status, 204)
  assert.equal((await appel('GET', '/moi', { cookie })).json.borneId, id)
  assert.deepEqual((await appel('GET', '/moi', { borne: jeton })).json, { role: 'BORNE', borneId: id, siteId: 1 })

  assert.equal((await appel('DELETE', `/bornes/${id}`, { cookie: admin })).status, 204)
  assert.equal((await appel('GET', '/moi', { cookie })).status, 401)
  assert.equal((await parPin(OPERATEUR, pin, jeton)).status, 401)
})

test('un nouveau PIN ferme les sessions et invalide l’ancien', async () => {
  const service = creerAuthService(db)
  const ancien = await service.attribuerPin(COLLECTEUR)
  const { cookie } = await parPin(COLLECTEUR, ancien)
  let nouveau = await service.attribuerPin(COLLECTEUR)
  if (nouveau === ancien) nouveau = await service.attribuerPin(COLLECTEUR)
  assert.equal((await appel('GET', '/moi', { cookie })).status, 401)
  assert.equal((await parPin(COLLECTEUR, autrePin(nouveau))).status, 401)
  assert.equal((await parPin(COLLECTEUR, nouveau)).status, 204)
})

test('un salarié désactivé perd sa session et son accès', async () => {
  const pin = await creerAuthService(db).attribuerPin(COLLECTEUR)
  const { cookie } = await parPin(COLLECTEUR, pin)
  db.exec('UPDATE salaries SET actif = 0')
  assert.equal((await appel('GET', '/moi', { cookie })).status, 401)
  assert.equal((await parPin(COLLECTEUR, pin)).status, 401)
})

test('chaque rôle est limité à ses droits', async () => {
  const { cookie: admin, jeton } = await preparerBorne()
  const cree = await appel('POST', '/comptes', { cookie: admin, corps: { identifiant: 'paie', role: 'RH' } })
  assert.equal(cree.status, 201)
  const rh = (await connecter('paie', cree.json.motDePasse)).cookie
  const salarie = (await parPin(COLLECTEUR, await creerAuthService(db).attribuerPin(COLLECTEUR))).cookie

  assert.equal((await appel('PUT', `/salaries/${COLLECTEUR}/pin`, { cookie: rh })).status, 200)
  const corps = { identifiant: 'intrus', role: 'ADMIN' }
  assert.equal((await appel('POST', '/comptes', { corps })).status, 401)
  assert.equal((await appel('POST', '/comptes', { cookie: rh, corps })).status, 403)
  assert.equal((await appel('POST', '/comptes', { borne: jeton, corps })).status, 403)
  assert.equal((await appel('GET', '/bornes', { cookie: rh })).status, 403)
  // La session du salarié a été fermée par le changement de PIN ci-dessus.
  assert.equal((await appel('GET', '/bornes', { cookie: salarie })).status, 401)
  const { pin } = (await appel('PUT', `/salaries/${COLLECTEUR}/pin`, { cookie: rh })).json
  const { cookie } = await parPin(COLLECTEUR, pin)
  assert.equal((await appel('PUT', `/salaries/${OPERATEUR}/pin`, { cookie })).status, 403)
  assert.equal((await appel('PUT', '/mot-de-passe', { cookie, corps: {} })).status, 403)
})

test('changer de mot de passe ferme les autres sessions', async () => {
  const autre = await cookieAdmin()
  const cookie = await cookieAdmin()
  const nouveau = 'une phrase assez longue'
  assert.equal((await appel('PUT', '/mot-de-passe', { cookie, corps: { ancien: 'faux', nouveau } })).status, 401)
  assert.equal((await appel('PUT', '/mot-de-passe', { cookie, corps: { ancien: mdpAdmin, nouveau: 'court' } })).status, 400)
  const ok = await appel('PUT', '/mot-de-passe', { cookie, corps: { ancien: mdpAdmin, nouveau } })
  assert.equal(ok.status, 204)
  assert.equal((await appel('GET', '/moi', { cookie: ok.cookie })).status, 200)
  assert.equal((await appel('GET', '/moi', { cookie: autre })).status, 401)
  assert.equal((await connecter('chef', nouveau)).status, 204)
})

test('désactiver un compte coupe sa session, jamais la sienne', async () => {
  const cookie = await cookieAdmin()
  const { json } = await appel('POST', '/comptes', { cookie, corps: { identifiant: 'paie', role: 'RH' } })
  const rh = (await connecter('paie', json.motDePasse)).cookie
  assert.equal((await appel('DELETE', `/comptes/${json.id}`, { cookie })).status, 204)
  assert.equal((await appel('GET', '/moi', { cookie: rh })).status, 401)
  const { accesId } = (await appel('GET', '/moi', { cookie })).json
  assert.equal((await appel('DELETE', `/comptes/${accesId}`, { cookie })).status, 409)
})

test('doublons, références absentes et corps invalides sont signalés', async () => {
  const { cookie } = await preparerBorne()
  assert.equal((await appel('POST', '/bornes', { cookie, corps: { nom: 'Entrée', siteId: 1 } })).status, 409)
  assert.equal((await appel('POST', '/bornes', { cookie, corps: { nom: 'Autre', siteId: 99 } })).status, 404)
  assert.equal((await appel('POST', '/comptes', { cookie, corps: { identifiant: 'Chef', role: 'RH' } })).status, 409)
  assert.equal((await appel('PUT', '/salaries/99/pin', { cookie })).status, 404)
  assert.equal((await appel('POST', '/connexion')).status, 400)
  assert.equal((await appel('GET', '/moi', { borne: 'faux' })).status, 401)
})

test('sur une borne, une session de gestion est courte et le reste après changement de mot de passe', async () => {
  const { cookie: admin, id, jeton } = await preparerBorne()
  const { enteteCookie, cookie } = await appel('POST', '/connexion', {
    borne: jeton, corps: { identifiant: 'chef', motDePasse: mdpAdmin },
  })
  assert.match(enteteCookie, /Max-Age=300;/)
  assert.equal((await appel('GET', '/moi', { cookie })).json.borneId, id)
  const corps = { ancien: mdpAdmin, nouveau: 'une phrase assez longue' }
  const change = await appel('PUT', '/mot-de-passe', { cookie, corps })
  assert.match(change.enteteCookie, /Max-Age=300;/)
  assert.equal((await appel('GET', '/comptes', { cookie: admin })).status, 401)
  const { json } = await appel('GET', '/comptes', { cookie: change.cookie })
  assert.deepEqual(json, [{ id: 1, identifiant: 'chef', role: 'ADMIN', actif: true }])
})
