import Database from 'better-sqlite3'
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { lireConfig } from './core/config.ts'
import { migrer, verifierIntegrite } from './core/db.ts'

/** Remplace la base par celle reçue sur l'entrée standard. L'application doit être arrêtée. */
const { DB_PATH } = lireConfig(process.env)
const recue = `${DB_PATH}.import`
try {
  await pipeline(process.stdin, createWriteStream(recue, { mode: 0o600 }))
  const db = new Database(recue, { fileMustExist: true })
  verifierIntegrite(db)
  if (db.pragma('user_version', { simple: true }) === 0) throw new Error('Ce fichier n’est pas une base AlchiPASS')
  const version = migrer(db)
  const { salaries } = db.prepare<[], { salaries: number }>('SELECT count(*) AS salaries FROM salaries').get()!
  db.pragma('journal_mode = DELETE')
  db.close()

  if (existsSync(DB_PATH)) {
    const ancienne = path.join(path.dirname(DB_PATH), `avant-restauration-${new Date().toISOString().replace(/[:.]/g, '')}`)
    mkdirSync(ancienne, { mode: 0o700 })
    // Le journal d'abord : il contient des écritures récentes et ne doit jamais s'appliquer à la nouvelle base.
    for (const suffixe of ['-wal', '-shm', '']) {
      const fichier = DB_PATH + suffixe
      if (existsSync(fichier)) renameSync(fichier, path.join(ancienne, path.basename(fichier)))
    }
    console.log(`Ancienne base gardée dans ${ancienne}`)
  }
  renameSync(recue, DB_PATH)
  console.log(`Base restaurée : schéma v${version}, ${salaries} salarié(s)`)
} finally {
  rmSync(recue, { force: true })
}
