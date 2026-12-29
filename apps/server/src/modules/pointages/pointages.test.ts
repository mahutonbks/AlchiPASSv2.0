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
const COMPLET = { gilet: true, bottes: true, casque: true }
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
  a('2026-03-10T08:00:00+01:00'); service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  a('2026-03-10T12:00:00+01:00'); service.pointer(mobile, { type: 'DEBUT_PAUSE' })
  a('2026-03-10T12:30:00+01:00'); service.pointer(mobile, { type: 'FIN_PAUSE', epi: COMPLET })
  a('2026-03-10T16:00:00+01:00'); service.pointer(surBorne, { type: 'DEPART' })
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
  assert.throws(() => service.pointer(mobile, { type: 'ARRIVEE', epi: COMPLET }), statut(403))
  assert.deepEqual(service.possibles(mobile), [])
  service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  assert.throws(() => service.pointer(mobile, { type: 'DEPART' }), statut(403))
  assert.deepEqual(service.possibles(mobile), ['DEBUT_PAUSE'])
  assert.deepEqual(service.possibles(surBorne), ['DEBUT_PAUSE', 'DEPART'])
  assert.throws(() => service.pointer({ ...mobile, fonction: 'OPERATEUR' }, { type: 'DEBUT_PAUSE' }), statut(403))
})

test('les enchaînements incohérents sont refusés', () => {
  a('2026-03-10T08:00:00+01:00')
  assert.throws(() => service.pointer(surBorne, { type: 'DEPART' }), statut(409))
  assert.throws(() => service.pointer(mobile, { type: 'DEBUT_PAUSE' }), statut(409))
  service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  assert.throws(() => service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET }), statut(409))
  service.pointer(surBorne, { type: 'DEBUT_PAUSE' })
  assert.throws(() => service.pointer(surBorne, { type: 'DEPART' }), statut(409))
})

test('un poste de nuit compte pour le jour de l’arrivée', () => {
  a('2026-03-10T22:00:00+01:00'); service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  a('2026-03-11T06:00:00+01:00'); service.pointer(surBorne, { type: 'DEPART' })
  assert.equal(service.postes(1, JOUR)[0]?.minutesTravail, 480)
  assert.deepEqual(service.postes(1, { du: '2026-03-11', au: '2026-03-11' }), [])
})

test('un départ oublié est signalé sans bloquer le lendemain', () => {
  a('2026-03-10T08:00:00+01:00'); service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  assert.deepEqual([service.postes(1, JOUR)[0]?.enCours, service.postes(1, JOUR)[0]?.anomalie], [true, false])
  a('2026-03-11T08:00:00+01:00'); service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  const postes = service.postes(1, { du: '2026-03-10', au: '2026-03-11' })
  assert.deepEqual(postes.map((p) => [p.enCours, p.anomalie]), [[false, true], [true, false]])
})

test('un pointage hors ligne garde son heure et ne se crée qu’une fois', () => {
  a('2026-03-10T08:00:00+01:00'); service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  const heure = 3_600_000
  a('2026-03-10T14:00:00+01:00')
  const debut = { cle: 'a', ilYaMs: 2 * heure }
  const premier = service.pointer(mobile, { type: 'DEBUT_PAUSE' }, debut)
  assert.equal(premier.horodatage, '2026-03-10T11:00:00.000Z')
  a('2026-03-10T14:05:00+01:00')
  assert.deepEqual(service.pointer(mobile, { type: 'DEBUT_PAUSE' }, debut), premier)
  const autre = { ...mobile, salarieId: 2 }
  assert.throws(() => service.pointer(autre, { type: 'DEBUT_PAUSE' }, debut), statut(409))

  const fin = { type: 'FIN_PAUSE' as const, epi: COMPLET }
  assert.throws(() => service.pointer(mobile, fin, { cle: 'b', ilYaMs: 3 * heure }), statut(409), 'avant le début')
  service.pointer(mobile, fin, { cle: 'c', ilYaMs: 500 })
  assert.equal(service.postes(1, JOUR)[0]?.minutesPause, 125)
  assert.deepEqual(service.postes(1, JOUR)[0]?.pointages.map((p) => p.horsLigne), [false, true, false])
})

test('un EPI manquant est signalé sans bloquer, même après annulation du pointage', () => {
  a('2026-03-10T08:00:00+01:00')
  service.pointer(surBorne, { type: 'ARRIVEE', epi: COMPLET })
  service.pointer(mobile, { type: 'DEBUT_PAUSE' })
  const epi = { ...COMPLET, casque: false }
  const { id } = service.pointer(mobile, { type: 'FIN_PAUSE', epi })
  assert.deepEqual(service.postes(1, JOUR)[0]?.pointages.map((p) => p.epi), [COMPLET, null, epi])
  const lire = () => service.epiManquants(JOUR).map((c) => [c.pointageId, c.borneId, c.epi, c.annule])
  assert.deepEqual(lire(), [[id, null, epi, false]])
  service.corriger({ salarieId: 1, motif: 'Erreur', annule: { source: 'POINTAGE', id } }, RH)
  assert.deepEqual(lire(), [[id, null, epi, true]])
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
  assert.throws(() => db.exec('UPDATE controles_epi SET casque = 0'), /immuable/)
  assert.throws(() => db.exec('DELETE FROM controles_epi'), /immuable/)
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
  assert.equal((await appel(distant, 'POST', '/', { type: 'ARRIVEE', epi: COMPLET })).status, 403)
  assert.equal((await appel(borne, 'POST', '/', { type: 'ARRIVEE', epi: COMPLET })).status, 201)
  assert.equal((await appel(distant, 'POST', '/', { type: 'DEBUT_PAUSE' })).status, 201)
  assert.equal((await appel(distant, 'POST', '/', { type: 'FIN_PAUSE' })).status, 400)
  const envoi = { cle: crypto.randomUUID(), ilYaMs: 17 * 3_600_000 }
  assert.equal((await appel(distant, 'POST', '/', { type: 'FIN_PAUSE', epi: COMPLET, envoi })).status, 400)
  assert.equal((await appel(distant, 'GET', `/epi-manquants?${periode}`)).status, 403)
  assert.deepEqual((await appel(rh, 'GET', `/epi-manquants?${periode}`)).json, [])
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
