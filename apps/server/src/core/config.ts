import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** 0.0.0.0 dans un conteneur, dont le port n'est publié qu'en local. */
  HOTE: z.string().min(1).default('127.0.0.1'),
  /** Contact transmis aux services de notification (Google, Apple, Mozilla) ; absent : pas d'envoi. */
  CONTACT_PUSH: z.string().regex(/^(mailto:|https:\/\/)\S+$/).optional(),
  DB_PATH: z.string().min(1).default('data/alchipass.db'),
})

export function lireConfig(env: NodeJS.ProcessEnv) {
  return schema.parse(env)
}
