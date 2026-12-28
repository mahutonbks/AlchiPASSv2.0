import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { migrer, ouvrirDb } from './db.ts'

test('les migrations sont rejouables sans effet', () => {
  const db = ouvrirDb(':memory:')
  const version = migrer(db)
  assert.equal(migrer(db), version)
  assert.equal(db.pragma('user_version', { simple: true }), version)
})

test('les clés étrangères sont appliquées', () => {
  const db = ouvrirDb(':memory:')
  migrer(db)
  assert.throws(
    () => db.exec("INSERT INTO salaries (nom, prenom, fonction, site_id) VALUES ('A', 'B', 'OPERATEUR', 99)"),
    /FOREIGN KEY/,
  )
})

test('refuse une base plus récente que le code', () => {
  const db = ouvrirDb(':memory:')
  db.pragma('user_version = 999')
  assert.throws(() => migrer(db), /version 999/)
})

test('une migration en échec est entièrement annulée', (t) => {
  const dossier = mkdtempSync(path.join(tmpdir(), 'alchipass-'))
  t.after(() => rmSync(dossier, { recursive: true }))
  writeFileSync(path.join(dossier, '001_casse.sql'), 'CREATE TABLE a (id INTEGER); INVALIDE;')
  const db = ouvrirDb(':memory:')
  assert.throws(() => migrer(db, dossier))
  assert.equal(db.pragma('user_version', { simple: true }), 0)
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'a'").get(), undefined)
})
