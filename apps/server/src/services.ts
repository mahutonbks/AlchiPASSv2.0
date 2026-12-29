import type { Db } from './core/db.ts'
import { creerAuthService } from './modules/auth/service.ts'
import { creerAvisService } from './modules/avis/service.ts'
import { creerCasquesService } from './modules/casques/service.ts'
import { creerPushService, type OptionsPush } from './modules/notifications/push.ts'
import { creerNotificationsService } from './modules/notifications/service.ts'
import { creerPlanningService } from './modules/planning/service.ts'
import { creerPointagesService } from './modules/pointages/service.ts'
import { creerSalariesService } from './modules/salaries/service.ts'
import { creerSecoursService } from './modules/secours/service.ts'
import { creerSignalementsService } from './modules/signalements/service.ts'

export type Services = ReturnType<typeof creerServices>

export function creerServices(db: Db, horloge: () => number = Date.now, optionsPush: OptionsPush = {}) {
  const auth = creerAuthService(db)
  const salaries = creerSalariesService(db)
  const pointages = creerPointagesService(db, horloge)
  const casques = creerCasquesService(db, { auth, salaries, pointages }, horloge)
  const planning = creerPlanningService(db, { salaries, pointages }, horloge)
  const secours = creerSecoursService(db, { casques, pointages }, horloge)
  const signalements = creerSignalementsService(db)
  const avis = creerAvisService(db, pointages, horloge)
  const notifications = creerNotificationsService(db, { salaries, planning, pointages, avis }, horloge)
  const push = creerPushService(db, optionsPush)
  return { auth, salaries, pointages, casques, secours, planning, signalements, avis, notifications, push }
}
