import { creerApp } from './app.ts'
import { lireConfig } from './core/config.ts'
import { migrer, ouvrirDb } from './core/db.ts'
import { creerServices } from './services.ts'

const config = lireConfig(process.env)
const db = ouvrirDb(config.DB_PATH)
const version = migrer(db)
const services = creerServices(db, Date.now, { contact: config.CONTACT_PUSH })

setInterval(async () => {
  try {
    services.notifications.planifier()
    await services.push.envoyer(services.notifications.aPousser())
  } catch (err) {
    console.error('Notifications', err)
  }
}, 30_000)

// Écoute locale uniquement : l'accès externe passe par le proxy HTTPS.
creerApp(db, services).listen(config.PORT, '127.0.0.1', (err) => {
  if (err) throw err
  console.log(`AlchiPASS sur http://127.0.0.1:${config.PORT} (schéma v${version})`)
})
