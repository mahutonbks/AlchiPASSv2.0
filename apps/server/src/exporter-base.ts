import Database from 'better-sqlite3'
import { createReadStream, rmSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { lireConfig } from './core/config.ts'
import { verifierIntegrite } from './core/db.ts'

/** Écrit sur la sortie standard une copie cohérente de la base, même pendant son utilisation. */
const { DB_PATH } = lireConfig(process.env)
const copie = `${DB_PATH}.export`
rmSync(copie, { force: true })
try {
  const db = new Database(DB_PATH, { fileMustExist: true })
  await db.backup(copie)
  db.close()

  const resultat = new Database(copie)
  resultat.pragma('journal_mode = DELETE') // un seul fichier, sans -wal
  verifierIntegrite(resultat)
  resultat.close()
  await pipeline(createReadStream(copie), process.stdout)
} finally {
  rmSync(copie, { force: true })
}
