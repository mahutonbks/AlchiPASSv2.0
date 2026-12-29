import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { beforeEach, test } from 'node:test'
import { creerApp } from '../../app.ts'
import { migrer, ouvrirDb, type Db } from '../../core/db.ts'
import { creerServices, type Services } from '../../services.ts'

const UID = '04A1B2C3'
const EPI = { gilet: true, bottes: true, casque: false }
const BORNE = { borneId: 1, siteId: 1 }
const HEURE = 3_600_000
const JOUR = { du: '2026-03-10', au: '2026-03-10' }

let db: Db
let s: Services
let maintenant: number
const a = (heure: string, jour = '2026-03-10') => { maintenant = Date.parse(`${jour}T${heure}:00+01:00`) }

beforeEach(() => {
  db = ouvrirDb(':memory:')
  migrer(db)
  db.exec(`
    INSERT INTO sites (id, nom) VALUES (1, 'Site A');
    INSERT INTO bornes (id, nom, site_id, jeton_hash) VALUES (1, 'Entrée', 1, 'x');
    INSERT INTO salaries (id, nom, prenom, fonction, site_id) VALUES (1, 'Un', 'A', 'OPERATEUR', 1);
    INSERT INTO acces (id, role, identifiant, secret_hash) VALUES (1, 'RH', 'paie', 'x');
    INSERT INTO casques (id, numero, uid) VALUES (1, 'C-001', '${UID}');`)
  s = creerServices(db, () => maintenant)
})

test('après une panne, les pointages sont créés à leur heure et attendent les RH', () => {
  a('06:00'); s.casques.attribuer(1, 1)
  a('17:00')
  const arrivee = { type: 'ARRIVEE' as const, epi: EPI }
  const envoi = { cle: 'a', ilYaMs: 9 * HEURE }
  const recu = s.secours.recevoir(BORNE, UID, arrivee, envoi)
  assert.deepEqual(s.secours.recevoir(BORNE, UID, arrivee, envoi), recu, 'renvoi sans doublon')
  s.secours.recevoir(BORNE, UID, { type: 'DEPART' }, { cle: 'b', ilYaMs: HEURE })

  const [poste] = s.pointages.postes(1, JOUR)
  assert.deepEqual([poste?.minutesTravail, poste?.anomalie, poste?.pointages[0]?.epi], [480, false, EPI])
  assert.deepEqual(s.secours.aVerifier().map((x) => [x.borne, x.salarieId, x.type, x.refus]), [
    ['Entrée', 1, 'ARRIVEE', null], ['Entrée', 1, 'DEPART', null],
  ])
  s.secours.verifier(recu.id, 1)
  assert.equal(s.secours.aVerifier().length, 1)
  assert.throws(() => s.secours.verifier(recu.id, 1), /déjà vérifié/)
})

test('l’attribution retenue est celle du jour du pointage', () => {
  a('06:00'); s.casques.attribuer(1, 1)
  a('09:00', '2026-03-12')
  s.secours.recevoir(BORNE, UID, { type: 'ARRIVEE', epi: EPI }, { cle: 'a', ilYaMs: 48 * HEURE })
  assert.equal(s.pointages.postes(1, JOUR).length, 1)
})

test('un pointage impossible est gardé avec son motif', () => {
  a('08:00')
  s.secours.recevoir(BORNE, UID, { type: 'DEPART' }, { cle: 'a', ilYaMs: 0 })
  s.casques.attribuer(1, 1)
  s.secours.recevoir(BORNE, UID, { type: 'DEPART' }, { cle: 'b', ilYaMs: 0 })
  assert.deepEqual(s.secours.aVerifier().map((x) => [x.salarieId, x.pointageId, x.refus]), [
    [null, null, 'Puce inconnue ou casque non attribué ce jour-là'],
    [1, null, 'Ce pointage ne suit pas le précédent'],
  ])
})

test('routes : seule une borne envoie, seuls les RH vérifient', async (t) => {
  const { jeton } = s.auth.creerBorne('Atelier', 1)
  const { motDePasse } = await s.auth.creerCompte('RH', 'rh2')
  const session = await s.auth.connecterCompte('rh2', motDePasse)
  const serveur = await new Promise<Server>((ok) => {
    const x: Server = creerApp(db).listen(0, '127.0.0.1', () => ok(x))
  })
  t.after(() => { serveur.close() })
  const { port } = serveur.address() as AddressInfo
  const appel = async (qui: Record<string, string>, methode: string, chemin = '', corps?: unknown) =>
    (await fetch(`http://127.0.0.1:${port}/api/secours${chemin}`, {
      method: methode,
      headers: { ...qui, 'Content-Type': 'application/json' },
      body: corps === undefined ? null : JSON.stringify(corps),
    })).status
  const borne = { Authorization: `Bearer ${jeton}` }
  const rh = { Cookie: `__Host-session=${session.jeton}` }
  const corps = { uid: UID, type: 'DEPART', envoi: { cle: crypto.randomUUID(), ilYaMs: 5 } }
  assert.equal(await appel({}, 'POST', '', corps), 401)
  assert.equal(await appel(rh, 'POST', '', corps), 403)
  assert.equal(await appel(borne, 'POST', '', { ...corps, type: 'ARRIVEE' }), 400, 'EPI exigés')
  assert.equal(await appel(borne, 'POST', '', corps), 201)
  assert.equal(await appel(borne, 'GET'), 403)
  assert.equal(await appel(borne, 'POST', '/1/verifier'), 403)
  assert.equal(await appel(rh, 'GET'), 200)
  assert.equal(await appel(rh, 'POST', '/1/verifier'), 204)
})
