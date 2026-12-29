import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { WebPushError } from 'web-push'
import { migrer, ouvrirDb, type Db } from '../../core/db.ts'
import { creerServices, type Services } from '../../services.ts'
import type { ActeurSalarie } from '../auth/service.ts'

const EPI = { gilet: true, bottes: true, casque: true }
const LUNDI = '2026-03-09'
const collecteur: ActeurSalarie = {
  role: 'SALARIE', accesId: 1, salarieId: 1, fonction: 'COLLECTEUR', siteId: 1, borneId: 1,
}
const operateur: ActeurSalarie = { ...collecteur, salarieId: 2, fonction: 'OPERATEUR' }

let db: Db
let s: Services
let maintenant: number

const a = (heure: string, jour = LUNDI) => { maintenant = Date.parse(`${jour}T${heure}:00+01:00`) }
const types = (salarieId = 1) => {
  s.notifications.planifier()
  return s.notifications.enCours(salarieId).map((n) => n.type)
}
const statut = (status: number) => (err: unknown) => (err as { status?: number }).status === status

beforeEach(() => {
  db = ouvrirDb(':memory:')
  migrer(db)
  db.exec(`
    INSERT INTO sites (id, nom) VALUES (1, 'Site A');
    INSERT INTO bornes (id, nom, site_id, jeton_hash) VALUES (1, 'Entrée', 1, 'x');
    INSERT INTO salaries (id, nom, prenom, fonction, site_id) VALUES
      (1, 'Un', 'A', 'COLLECTEUR', 1), (2, 'Deux', 'B', 'OPERATEUR', 1);`)
  s = creerServices(db, () => maintenant)
  const poste = { nature: 'TRAVAIL' as const, debut: '08:00', fin: '16:00' }
  for (const id of [1, 2]) s.planning.definirSemaine(id, LUNDI, [poste, poste, null, null, null, null, null])
})

test('rappels d’un collecteur au fil de la journée', () => {
  a('07:49'); assert.deepEqual(types(), [])
  a('07:50'); assert.deepEqual(types(), ['RAPPEL_ARRIVEE'])
  assert.deepEqual(types(), ['RAPPEL_ARRIVEE'], 'pas de doublon')
  const { id } = s.notifications.enCours(1)[0]!
  assert.throws(() => s.notifications.lire(id, 2), statut(404))
  s.notifications.lire(id, 1)
  assert.deepEqual(types(), [])

  a('08:00'); s.pointages.pointer(collecteur, { type: 'ARRIVEE', epi: EPI })
  a('10:25'); assert.deepEqual(types(), ['RAPPEL_PAUSE'])
  a('10:30'); s.pointages.pointer(collecteur, { type: 'DEBUT_PAUSE' })
  a('11:00'); assert.deepEqual(types(), [], 'rappel de fin trop tardif pour être créé')
  s.pointages.pointer(collecteur, { type: 'FIN_PAUSE', epi: EPI })
  a('16:00'); assert.deepEqual(types(), ['RAPPEL_DEPART'])
  a('16:31'); assert.deepEqual(types(), [])
})

test('pas de rappel si déjà arrivé, ni pour un opérateur', () => {
  a('07:45')
  s.pointages.pointer(collecteur, { type: 'ARRIVEE', epi: EPI })
  a('07:50')
  assert.deepEqual([types(1), types(2)], [[], []])
})

test('l’avis est demandé à tous après le départ, une fois', () => {
  a('08:00'); s.pointages.pointer(operateur, { type: 'ARRIVEE', epi: EPI })
  assert.throws(() => s.avis.donner(2, 4, ''), statut(409))
  a('16:00'); s.pointages.pointer(operateur, { type: 'DEPART' })
  assert.deepEqual(types(2), ['DEMANDE_AVIS'])
  assert.equal(s.avis.donner(2, 4, 'Bien').jour, LUNDI)
  assert.deepEqual(types(2), [])
  assert.throws(() => s.avis.donner(2, 5, ''), statut(409))
  assert.deepEqual(s.avis.lister({ du: LUNDI, au: LUNDI }).map((x) => [x.salarieId, x.note]), [[2, 4]])
})

test('écarts entre planning et pointages', () => {
  const ecarts = (jour = LUNDI) =>
    s.planning.ecarts({ du: jour, au: jour }).sort((x, y) => x.salarieId - y.salarieId)
      .map((e) => [e.salarieId, e.type, e.minutes])
  a('08:05'); assert.deepEqual(ecarts(), [])
  a('08:06'); assert.deepEqual(ecarts(), [[1, 'ABSENT', null], [2, 'ABSENT', null]])
  a('08:20'); s.pointages.pointer(collecteur, { type: 'ARRIVEE', epi: EPI })
  a('15:30'); s.pointages.pointer(collecteur, { type: 'DEPART' })
  assert.deepEqual(ecarts(), [[1, 'RETARD', 20], [1, 'DEPART_ANTICIPE', 30], [2, 'ABSENT', null]])

  a('08:00', '2026-03-11'); s.pointages.pointer(operateur, { type: 'ARRIVEE', epi: EPI })
  assert.deepEqual(ecarts('2026-03-11'), [[2, 'HORS_PLANNING', null]])
  a('08:00', '2026-03-12')
  assert.deepEqual(ecarts('2026-03-11'), [[2, 'POINTAGE_INCOHERENT', null], [2, 'HORS_PLANNING', null]])
})

test('écarts d’un poste de nuit', () => {
  s.planning.definirSemaine(1, LUNDI, [{ nature: 'TRAVAIL', debut: '22:00', fin: '06:00' }, ...Array(6).fill(null)])
  a('22:00'); s.pointages.pointer(collecteur, { type: 'ARRIVEE', epi: EPI })
  a('06:00', '2026-03-10'); s.pointages.pointer(collecteur, { type: 'DEPART' })
  assert.deepEqual(s.planning.ecarts({ du: LUNDI, au: '2026-03-10' }).filter((e) => e.salarieId === 1), [])
})

test('push : envoyé une fois, aux téléphones abonnés, et oublié si désinstallé', async () => {
  const recus: string[] = []
  let statutHttp: number | undefined
  const services = creerServices(db, () => maintenant, {
    contact: 'mailto:test@exemple.fr',
    envoi: async ({ endpoint }, contenu, cles) => {
      if (statutHttp) throw new WebPushError('refusé', statutHttp, {}, '', endpoint)
      recus.push(`${endpoint} ${JSON.parse(contenu).type} ${cles.publicKey === services.push.clePublique()}`)
    },
  })
  const envoyer = async () => {
    services.notifications.planifier()
    await services.push.envoyer(services.notifications.aPousser())
  }
  services.push.abonner(1, { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } })
  a('07:50'); await envoyer(); await envoyer()
  assert.deepEqual(recus, ['https://fcm.googleapis.com/x RAPPEL_ARRIVEE true'])

  statutHttp = 410
  a('07:50', '2026-03-10'); await envoyer()
  assert.equal(db.prepare('SELECT 1 FROM abonnements_push').get(), undefined)
  assert.equal(s.push.clePublique(), null, 'désactivé sans contact')
})
