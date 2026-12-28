import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_PATH: z.string().min(1).default('data/alchipass.db'),
})

export function lireConfig(env: NodeJS.ProcessEnv) {
  return schema.parse(env)
}
