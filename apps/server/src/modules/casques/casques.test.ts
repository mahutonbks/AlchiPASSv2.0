import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { beforeEach, test } from 'node:test'
import { creerApp } from '../../app.ts'
import { migrer, ouvrirDb, type Db } from '../../core/db.ts'
import { creerAuthService, type ActeurSalarie } from '../auth/service.ts'
import { creerPointagesService, type PointagesService } from '../pointages/service.ts'
import { creerSalariesService } from '../salaries/service.ts'
import { creerCasquesService, type CasquesService } from './service.ts'

const UID = '04A1B2C3'
const UID_LONG = '04A1B2C3D4E5F6'

let db: Db
let casques: CasquesService
let pointages: PointagesService
let maintenant: number

const a = (iso: string) => { maintenant = Date.parse(iso) }
const porteur = () => {
  const identite = casques.identifier(UID)
  return identite.type === 'SALARIE' ? identite.salarieId : null
}
const statut = (status: number) => (err: unknown) => (err as { status?: number }).status === status

beforeEach(() => {
  db = ouvrirDb(':memory:')
  migrer(db)
  db.exec(`
    INSERT INTO sites (id, nom) VALUES (1, 'Site A');
    INSERT INTO bornes (id, nom, site_id, jeton_hash) VALUES (1, 'Entrée', 1, 'x');
    INSERT INTO salaries (id, nom, prenom, fonction, site_id, actif) VALUES
      (1, 'Un', 'A', 'OPERATEUR', 1, 1), (2, 'Deux', 'B', 'OPERATEUR', 1, 1), (3, 'Trois', 'C', 'OPERATEUR', 1, 0);
    INSERT INTO casques (id, numero, uid) VALUES (1, 'C-001', '${UID}'), (2, 'C-002', '${UID_LONG}');`)
  pointages = creerPointagesService(db, () => maintenant)
  casques = creerCasquesService(
    db, { auth: creerAuthService(db), salaries: creerSalariesService(db), pointages }, () => maintenant,
  )
  a('2026-03-10T08:00:00+01:00')
})

test('un casque identifie son porteur du jour seulement', () => {
  assert.throws(() => casques.identifier(UID), statut(404))
  casques.attribuer(1, 1)
  assert.deepEqual(casques.identifier(UID), { type: 'SALARIE', salarieId: 1, nom: 'Un', prenom: 'A' })
  a('2026-03-11T08:00:00+01:00')
  assert.throws(() => casques.identifier(UID), statut(404))
})

test('de nuit, le casque de la veille reste valable jusqu’au départ', () => {
  const salarie: ActeurSalarie = {
    role: 'SALARIE', accesId: 1, salarieId: 1, fonction: 'OPERATEUR', siteId: 1, borneId: 1,
  }
  a('2026-03-10T22:00:00+01:00')
  casques.attribuer(1, 1)
  pointages.pointer(salarie, { type: 'ARRIVEE', epi: { gilet: true, bottes: true, casque: true } })
  a('2026-03-11T06:00:00+01:00')
  assert.equal(porteur(), 1)
  casques.attribuer(1, 2)
  assert.equal(porteur(), 2)
  casques.retirer(casques.attributions()[0]!.id)
  pointages.pointer(salarie, { type: 'DEPART' })
  assert.throws(() => casques.identifier(UID), statut(404))
})

test('un casque par salarié et un salarié par casque', () => {
  casques.attribuer(1, 1)
  casques.attribuer(2, 2)
  assert.throws(() => casques.attribuer(2, 1), statut(409))
  assert.equal(porteur(), 1, 'l’échec ne retire pas le casque précédent')
  casques.retirer(casques.attributions()[1]!.id)
  casques.attribuer(2, 1)
  assert.deepEqual(casques.attributions().map((x) => [x.casqueId, x.salarieId]), [[2, 1]])
})

test('casque hors service, salarié désactivé et jour passé sont refusés', () => {
  casques.attribuer(1, 1)
  casques.modifier(1, { numero: 'C-001', uid: UID, etat: 'DEFECTUEUX' })
  assert.throws(() => casques.identifier(UID), statut(404))
  assert.throws(() => casques.attribuer(1, 2), statut(409))
  assert.throws(() => casques.attribuer(2, 3), statut(404))
  assert.throws(() => casques.attribuer(9, 1), statut(404))
  assert.throws(() => casques.attribuer(2, 1, '2026-03-09'), statut(400))
})

test('un badge de gestion désigne un compte actif, jamais un casque', () => {
  db.exec(`INSERT INTO acces (id, role, identifiant, salarie_id, secret_hash) VALUES
    (1, 'RH', 'paie', NULL, 'x'), (2, 'SALARIE', NULL, 1, 'x')`)
  const { id } = casques.creerBadge('AABBCCDD', 1)
  assert.deepEqual(casques.identifier('AABBCCDD'), { type: 'COMPTE', identifiant: 'paie', role: 'RH' })
  assert.throws(() => casques.creerBadge('11223344', 2), statut(404))
  assert.throws(() => casques.creerBadge('AABBCCDD', 1), statut(409))
  assert.throws(() => casques.creerBadge(UID, 1), statut(409))
  assert.throws(() => casques.creer({ numero: 'C-9', uid: 'AABBCCDD', etat: 'ACTIF' }), statut(409))
  assert.throws(() => casques.modifier(1, { numero: 'C-001', uid: 'AABBCCDD', etat: 'ACTIF' }), statut(409))
  db.exec('UPDATE acces SET actif = 0 WHERE id = 1')
  assert.throws(() => casques.identifier('AABBCCDD'), statut(404))
  casques.supprimerBadge(id)
  assert.deepEqual(casques.badges(), [])
})

test('routes : droits et validation', async (t) => {
  const auth = creerAuthService(db)
  const { jeton: borne } = auth.creerBorne('Atelier', 1)
  const { motDePasse } = await auth.creerCompte('RH', 'paie')
  const { jeton } = await auth.connecterCompte('paie', motDePasse)
  const serveur = await new Promise<Server>((ok) => {
    const s: Server = creerApp(db).listen(0, '127.0.0.1', () => ok(s))
  })
  t.after(() => { serveur.close() })
  const appel = async (qui: Record<string, string>, methode: string, chemin: string, corps?: unknown) => {
    const res = await fetch(`http://127.0.0.1:${(serveur.address() as AddressInfo).port}/api/casques${chemin}`, {
      method: methode,
      headers: { ...qui, 'Content-Type': 'application/json' },
      body: corps === undefined ? null : JSON.stringify(corps),
    })
    const texte = await res.text()
    return { status: res.status, json: texte ? JSON.parse(texte) : undefined }
  }
  const rh = { Cookie: `__Host-session=${jeton}` }
  const pi = { Authorization: `Bearer ${borne}` }

  assert.equal((await appel({}, 'POST', '/identifier', { uid: UID })).status, 401)
  assert.equal((await appel(rh, 'POST', '/identifier', { uid: UID })).status, 403)
  assert.equal((await appel(pi, 'GET', '/')).status, 403)

  const cree = await appel(rh, 'POST', '/', { numero: 'C-003', uid: 'aabbccdd' })
  assert.deepEqual([cree.status, cree.json.uid, cree.json.etat], [201, 'AABBCCDD', 'ACTIF'])
  assert.equal((await appel(rh, 'POST', '/', { numero: 'c-003', uid: '11223344' })).status, 409)
  assert.equal((await appel(rh, 'POST', '/', { numero: 'C-004', uid: 'xyz' })).status, 400)
  assert.equal((await appel(rh, 'PUT', '/99', { numero: 'C-9', uid: '11223344', etat: 'ACTIF' })).status, 404)

  assert.equal((await appel(rh, 'GET', '/badges')).status, 403)
  assert.equal((await appel(rh, 'POST', '/badges', { uid: '11223344', accesId: 1 })).status, 403)

  const attribution = await appel(rh, 'POST', '/attributions', { casqueId: cree.json.id, salarieId: 1 })
  assert.equal(attribution.status, 201)
  assert.equal((await appel(pi, 'POST', '/identifier', { uid: 'aabbccdd' })).json.salarieId, 1)
  assert.equal((await appel(rh, 'GET', '/attributions')).json.length, 1)
  assert.equal((await appel(rh, 'DELETE', `/attributions/${attribution.json.id}`)).status, 204)
  assert.equal((await appel(pi, 'POST', '/identifier', { uid: 'aabbccdd' })).status, 404)
})
