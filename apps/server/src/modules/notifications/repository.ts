import type { Db } from '../../core/db.ts'

export type TypeNotification =
  | 'RAPPEL_ARRIVEE' | 'RAPPEL_PAUSE' | 'RAPPEL_FIN_PAUSE' | 'RAPPEL_DEPART' | 'DEMANDE_AVIS'
export type Notification = { id: number; type: TypeNotification; cle: string; creeLe: number }

export function creerNotificationsRepository(db: Db) {
  const inserer = db.prepare(`
    INSERT INTO notifications (salarie_id, type, cle, cree_le, expire_le) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT DO NOTHING`)
  const enCours = db.prepare<[number, number], Notification>(`
    SELECT id, type, cle, cree_le AS creeLe FROM notifications
    WHERE salarie_id = ? AND lue_le IS NULL AND expire_le > ? ORDER BY id`)
  const aPousser = db.prepare<[number], Notification & { salarieId: number }>(`
    SELECT id, type, cle, cree_le AS creeLe, salarie_id AS salarieId FROM notifications
    WHERE pousse_le IS NULL AND lue_le IS NULL AND expire_le > ? ORDER BY id`)
  const marquerPoussee = db.prepare('UPDATE notifications SET pousse_le = ? WHERE id = ?')
  const lire = db.prepare('UPDATE notifications SET lue_le = ? WHERE id = ? AND salarie_id = ? AND lue_le IS NULL')
  const purger = db.prepare('DELETE FROM notifications WHERE expire_le < ?')

  return {
    inserer: (salarieId: number, type: TypeNotification, cle: string, creeLe: number, expireLe: number) => {
      inserer.run(salarieId, type, cle, creeLe, expireLe)
    },
    enCours: (salarieId: number, maintenant: number) => enCours.all(salarieId, maintenant),
    aPousser: (maintenant: number) => aPousser.all(maintenant),
    marquerPoussee: (id: number, le: number) => { marquerPoussee.run(le, id) },
    lire: (id: number, salarieId: number, le: number) => lire.run(le, id, salarieId).changes > 0,
    purger: (avant: number) => { purger.run(avant) },
  }
}
