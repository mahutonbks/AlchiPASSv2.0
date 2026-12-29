import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { beforeEach, test } from 'node:test'
import { creerApp } from '../../app.ts'
import { debutJourParis, jourParis } from '../../core/dates.ts'
import { migrer, ouvrirDb, type Db } from '../../core/db.ts'
import { creerAuthService, type ActeurSalarie } from '../auth/service.ts'
import { creerPointagesService, type PointagesService } from './service.ts'

const surBorne: ActeurSalarie = {
  role: 'SALARIE', accesId: 2, salarieId: 1, fonction: 'COLLECTEUR', siteId: 1, borneId: 1,
}
const mobile: ActeurSalarie = { ...surBorne, borneId: null }
const RH = 1
const JOUR = { du: '2026-03-10', au: '2026-03-10' }

let db: Db
let service: PointagesService
let maintenant: number

const a = (iso: string) => { maintenant = Date.parse(iso) }
const statut = (status: number) => (err: unknown) => (err as { status?: number }).status === status

beforeEach(() => {
  db = ouvrirDb(':memory:')
  migrer(db)
  db.exec(`
    INSERT INTO sites (id, nom) VALUES (1, 'Site A');
    INSERT INTO bornes (id, nom, site_id, jeton_hash) VALUES (1, 'Entrée', 1, 'x');
    INSERT INTO salaries (id, nom, prenom, fonction, site_id) VALUES
      (1, 'Un', 'A', 'COLLECTEUR', 1), (2, 'Deux', 'B', 'OPERATEUR', 1);
    INSERT INTO acces (id, role, identifiant, secret_hash) VALUES (1, 'RH', 'paie', 'x');`)
  service = creerPointagesService(db, () => maintenant)
})

function journee() {
  a('2026-03-10T08:00:00+01:00'); service.pointer(surBorne, 'ARRIVEE')
  a('2026-03-10T12:00:00+01:00'); service.pointer(mobile, 'DEBUT_PAUSE')
  a('2026-03-10T12:30:00+01:00'); service.pointer(mobile, 'FIN_PAUSE')
  a('2026-03-10T16:00:00+01:00'); service.pointer(surBorne, 'DEPART')
}

test('journée complète avec pause à distance', () => {
  journee()
  const [poste, ...reste] = service.postes(1, JOUR)
  assert.equal(reste.length, 0)
  assert.deepEqual(
    [poste?.jour, poste?.minutesTravail, poste?.minutesPause, poste?.enCours, poste?.anomalie],
    ['2026-03-10', 450, 30, false, false],
  )
})

test('à distance, un collecteur ne pointe que ses pauses', () => {
  a('2026-03-10T08:00:00+01:00')
  assert.throws(() => service.pointer(mobile, 'ARRIVEE'), statut(403))
  assert.deepEqual(service.possibles(mobile), [])
  service.pointer(surBorne, 'ARRIVEE')
  assert.throws(() => service.pointer(mobile, 'DEPART'), statut(403))
  assert.deepEqual(service.possibles(mobile), ['DEBUT_PAUSE'])
  assert.deepEqual(service.possibles(surBorne), ['DEBUT_PAUSE', 'DEPART'])
  assert.throws(() => service.pointer({ ...mobile, fonction: 'OPERATEUR' }, 'DEBUT_PAUSE'), statut(403))
})

test('les enchaînements incohérents sont refusés', () => {
  a('2026-03-10T08:00:00+01:00')
  assert.throws(() => service.pointer(surBorne, 'DEPART'), statut(409))
  assert.throws(() => service.pointer(mobile, 'DEBUT_PAUSE'), statut(409))
  service.pointer(surBorne, 'ARRIVEE')
  assert.throws(() => service.pointer(surBorne, 'ARRIVEE'), statut(409))
  service.pointer(surBorne, 'DEBUT_PAUSE')
  assert.throws(() => service.pointer(surBorne, 'DEPART'), statut(409))
})

test('un poste de nuit compte pour le jour de l’arrivée', () => {
  a('2026-03-10T22:00:00+01:00'); service.pointer(surBorne, 'ARRIVEE')
  a('2026-03-11T06:00:00+01:00'); service.pointer(surBorne, 'DEPART')
  assert.equal(service.postes(1, JOUR)[0]?.minutesTravail, 480)
  assert.deepEqual(service.postes(1, { du: '2026-03-11', au: '2026-03-11' }), [])
})

test('un départ oublié est signalé sans bloquer le lendemain', () => {
  a('2026-03-10T08:00:00+01:00'); service.pointer(surBorne, 'ARRIVEE')
  assert.deepEqual([service.postes(1, JOUR)[0]?.enCours, service.postes(1, JOUR)[0]?.anomalie], [true, false])
  a('2026-03-11T08:00:00+01:00'); service.pointer(surBorne, 'ARRIVEE')
  const postes = service.postes(1, { du: '2026-03-10', au: '2026-03-11' })
  assert.deepEqual(postes.map((p) => [p.enCours, p.anomalie]), [[false, true], [true, false]])
})

test('corriger remplace sans toucher à l’original, et se corrige à son tour', () => {
  journee()
  const depart = service.postes(1, JOUR)[0]!.pointages.at(-1)!
  const demande = { salarieId: 1, motif: 'Parti plus tard' }
  const annule = { source: depart.source, id: depart.id }
  const id = service.corriger(
    { ...demande, annule, ajout: { type: 'DEPART', horodatage: Date.parse('2026-03-10T16:00:00+01:00') - 3_600_000 } },
    RH,
  )
  assert.equal(service.postes(1, JOUR)[0]?.minutesTravail, 390)
  assert.throws(() => service.corriger({ ...demande, annule }, RH), statut(404))
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM pointages').get() as { n: number }).n, 4)

  service.corriger({ ...demande, annule: { source: 'CORRECTION', id } }, RH)
  a('2026-03-12T08:00:00+01:00')
  assert.equal(service.postes(1, JOUR)[0]?.anomalie, true)
  const trace = service.corrections(1, JOUR)
  assert.deepEqual(trace.map((c) => [c.auteurId, c.motif]), [[RH, 'Parti plus tard'], [RH, 'Parti plus tard']])
})

test('corrections invalides refusées', () => {
  journee()
  const ajout = { type: 'DEPART' as const, horodatage: maintenant + 1 }
  assert.throws(() => service.corriger({ salarieId: 1, motif: 'Futur', ajout }, RH), statut(400))
  ajout.horodatage = maintenant
  assert.throws(() => service.corriger({ salarieId: 99, motif: 'Inconnu', ajout }, RH), statut(404))
  const { source, id } = service.postes(1, JOUR)[0]!.pointages[0]!
  assert.throws(() => service.corriger({ salarieId: 2, motif: 'Autre', annule: { source, id } }, RH), statut(404))
})

test('la base refuse de modifier ou supprimer un pointage ou une correction', () => {
  journee()
  service.corriger({ salarieId: 1, motif: 'Test', ajout: { type: 'DEPART', horodatage: maintenant } }, RH)
  for (const table of ['pointages', 'corrections']) {
    assert.throws(() => db.exec(`UPDATE ${table} SET horodatage = 1`), /immuable/)
    assert.throws(() => db.exec(`DELETE FROM ${table}`), /immuable/)
  }
})

test('les jours suivent Paris, changements d’heure compris', () => {
  assert.equal(jourParis(Date.parse('2026-07-01T22:30:00Z')), '2026-07-02')
  assert.equal(debutJourParis('2026-03-29'), Date.parse('2026-03-28T23:00:00Z'))
  assert.equal(debutJourParis('2026-03-30'), Date.parse('2026-03-29T22:00:00Z'))
  assert.equal(debutJourParis('2026-10-25'), Date.parse('2026-10-24T22:00:00Z'))
  assert.equal(debutJourParis('2026-10-26'), Date.parse('2026-10-25T23:00:00Z'))
})

test('routes : droits et validation', async (t) => {
  const auth = creerAuthService(db)
  const serveur = await new Promise<Server>((ok) => {
    const s: Server = creerApp(db).listen(0, '127.0.0.1', () => ok(s))
  })
  t.after(() => { serveur.close() })
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/api/pointages`
  const appel = async (jeton: string, methode: string, chemin: string, corps?: unknown) => {
    const res = await fetch(base + chemin, {
      method: methode,
      headers: { Cookie: `__Host-session=${jeton}`, 'Content-Type': 'application/json' },
      body: corps === undefined ? null : JSON.stringify(corps),
    })
    return { status: res.status, json: await res.json() }
  }
  const { motDePasse } = await auth.creerCompte('RH', 'rh2')
  const rh = (await auth.connecterCompte('rh2', motDePasse)).jeton
  const pin = await auth.attribuerPin(1)
  const borne = (await auth.connecterSalarie(1, pin, 1)).jeton
  const distant = (await auth.connecterSalarie(1, pin, null)).jeton

  const jour = jourParis(Date.now())
  const periode = `du=${jour}&au=${jour}`
  assert.equal((await appel('', 'GET', `/moi?${periode}`)).status, 401)
  assert.equal((await appel(distant, 'POST', '/', { type: 'ARRIVEE' })).status, 403)
  assert.equal((await appel(borne, 'POST', '/', { type: 'ARRIVEE' })).status, 201)
  assert.equal((await appel(distant, 'POST', '/', { type: 'DEBUT_PAUSE' })).status, 201)
  assert.deepEqual((await appel(distant, 'GET', '/possibles')).json, ['FIN_PAUSE'])
  assert.equal((await appel(distant, 'GET', `/moi?${periode}`)).json[0].pointages.length, 2)
  assert.equal((await appel(distant, 'GET', `/?salarieId=2&${periode}`)).status, 403)
  assert.equal((await appel(rh, 'POST', '/', { type: 'DEPART' })).status, 403)
  assert.equal((await appel(rh, 'GET', `/?salarieId=1&${periode}`)).json.length, 1)
  assert.equal((await appel(rh, 'GET', '/?salarieId=1&du=2026-01-01&au=2026-12-31')).status, 400)

  const ajout = { type: 'FIN_PAUSE', horodatage: new Date().toISOString() }
  assert.equal((await appel(borne, 'POST', '/corrections', { salarieId: 1, motif: 'Oubli', ajout })).status, 403)
  assert.equal((await appel(rh, 'POST', '/corrections', { salarieId: 1, ajout })).status, 400)
  assert.equal((await appel(rh, 'POST', '/corrections', { salarieId: 1, motif: 'Oubli' })).status, 400)
  assert.equal((await appel(rh, 'POST', '/corrections', { salarieId: 1, motif: 'Oubli', ajout })).status, 201)
  assert.equal((await appel(rh, 'GET', `/corrections?salarieId=1&${periode}`)).json[0].motif, 'Oubli')
})
