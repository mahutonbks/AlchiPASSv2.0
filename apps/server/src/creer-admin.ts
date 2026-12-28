import { lireConfig } from './core/config.ts'
import { migrer, ouvrirDb } from './core/db.ts'
import { creerAuthService } from './modules/auth/service.ts'

const identifiant = process.argv[2]?.trim() ?? ''
if (identifiant.length < 3 || identifiant.length > 50) {
  console.error('Usage : npm run creer-admin -- <identifiant de 3 à 50 caractères>')
  process.exit(1)
}

const db = ouvrirDb(lireConfig(process.env).DB_PATH)
migrer(db)
const motDePasse = await creerAuthService(db).creerOuReinitialiserAdmin(identifiant)
db.close()
console.log(`Administrateur « ${identifiant} », mot de passe (affiché une seule fois) : ${motDePasse}`)
