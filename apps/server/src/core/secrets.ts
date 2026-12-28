import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

const TAILLE = 32
// Environ 32 Mo par calcul (recommandation OWASP pour scrypt).
const OPTIONS: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }

function deriver(secret: string, sel: Buffer): Promise<Buffer> {
  return new Promise((ok, ko) => {
    scrypt(secret, sel, TAILLE, OPTIONS, (err, cle) => (err ? ko(err) : ok(cle)))
  })
}

/** Pour les mots de passe et PIN : lent et salé. */
export async function hacherSecret(secret: string): Promise<string> {
  const sel = randomBytes(16)
  return `${sel.toString('base64url')}.${(await deriver(secret, sel)).toString('base64url')}`
}

export async function verifierSecret(secret: string, hash: string): Promise<boolean> {
  const [sel = '', cle = ''] = hash.split('.')
  return timingSafeEqual(await deriver(secret, Buffer.from(sel, 'base64url')), Buffer.from(cle, 'base64url'))
}

export function genererJeton(octets = 32): string {
  return randomBytes(octets).toString('base64url')
}

/** Pour les jetons aléatoires : leur entropie rend un hachage lent inutile. */
export function empreinte(jeton: string): string {
  return createHash('sha256').update(jeton).digest('base64url')
}
