import Database from 'better-sqlite3'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { ErreurHttp } from './erreurs.ts'

const DOSSIER_MIGRATIONS = path.join(import.meta.dirname, '..', 'migrations')
const NOM_MIGRATION = /^(\d{3})_[a-z0-9_]+\.sql$/

export type Db = Database.Database

export function ouvrirDb(chemin: string): Db {
  if (chemin !== ':memory:') mkdirSync(path.dirname(chemin), { recursive: true })
  const db = new Database(chemin)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  return db
}

/** Applique les migrations manquantes ; la version vit dans PRAGMA user_version. */
export function migrer(db: Db, dossier = DOSSIER_MIGRATIONS): number {
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith('.sql')).sort()
  fichiers.forEach((fichier, i) => {
    if (Number(NOM_MIGRATION.exec(fichier)?.[1]) !== i + 1) {
      throw new Error(`Migration mal numérotée : ${fichier}`)
    }
  })

  const actuelle = db.pragma('user_version', { simple: true }) as number
  if (actuelle > fichiers.length) {
    throw new Error(`Base en version ${actuelle}, code en version ${fichiers.length}`)
  }

  fichiers.slice(actuelle).forEach((fichier, i) => {
    db.transaction(() => {
      db.exec(readFileSync(path.join(dossier, fichier), 'utf8'))
      db.pragma(`user_version = ${actuelle + i + 1}`)
    })()
  })
  return fichiers.length
}

export function verifierIntegrite(db: Db): void {
  const etat = db.pragma('integrity_check', { simple: true })
  if (etat !== 'ok') throw new Error(`Base endommagée : ${etat}`)
}

function codeSqlite(err: unknown): unknown {
  return err instanceof Error && 'code' in err ? err.code : undefined
}

/** Convertit une violation de contrainte en erreur pour le client. */
export function traduireContrainte(err: unknown, siDoublon: string, siReferenceAbsente: string): never {
  const code = codeSqlite(err)
  if (code === 'SQLITE_CONSTRAINT_UNIQUE') throw new ErreurHttp(409, siDoublon)
  if (code === 'SQLITE_CONSTRAINT_FOREIGNKEY') throw new ErreurHttp(404, siReferenceAbsente)
  throw err
}
