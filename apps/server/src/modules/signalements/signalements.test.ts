import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { creerApp } from '../../app.ts'
import { migrer, ouvrirDb } from '../../core/db.ts'
import { creerAuthService } from '../auth/service.ts'

const db = ouvrirDb(':memory:')
const BOTTES = { gilet: false, bottes: true, casque: false }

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

test('un salarié signale, les RH suivent et clôturent', async () => {
  const cree = await appel(salarie, 'POST', '/signalements/moi', { equipements: BOTTES, details: ' Semelle percée ' })
  assert.equal(cree.status, 201)
  const pourAutrui = await appel(rh, 'POST', '/signalements', { salarieId: 2, equipements: BOTTES })
  assert.equal(pourAutrui.status, 201)

  const miens = (await appel(salarie, 'GET', '/signalements/moi')).json
  assert.equal(miens.length, 1)
  assert.deepEqual([miens[0].equipements, miens[0].details, miens[0].traiteLe], [BOTTES, 'Semelle percée', null])

  const traiter = `/signalements/${cree.json.id}/traiter`
  assert.equal((await appel(salarie, 'POST', traiter)).status, 403)
  assert.equal((await appel(rh, 'POST', traiter)).status, 204)
  assert.equal((await appel(rh, 'POST', traiter)).status, 409)
  assert.equal((await appel(rh, 'POST', '/signalements/99/traiter')).status, 404)

  const ids = async (etat: string) =>
    (await appel(rh, 'GET', `/signalements?etat=${etat}`)).json.map((s: { id: number }) => s.id)
  assert.deepEqual([await ids('EN_COURS'), await ids('TRAITE')], [[pourAutrui.json.id], [cree.json.id]])
})

test('signalements : droits et validation', async () => {
  const equipements = { ...BOTTES, bottes: false }
  assert.equal((await appel(salarie, 'POST', '/signalements/moi', { equipements })).status, 400)
  assert.equal((await appel(salarie, 'GET', '/signalements')).status, 403)
  assert.equal((await appel(salarie, 'POST', '/signalements', { salarieId: 2, equipements: BOTTES })).status, 403)
  assert.equal((await appel(rh, 'POST', '/signalements', { salarieId: 99, equipements: BOTTES })).status, 404)
})
