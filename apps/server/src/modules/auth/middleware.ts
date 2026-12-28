import type { Request, RequestHandler, Response } from 'express'
import { ErreurHttp } from '../../core/erreurs.ts'
import type { Acteur, AuthService, NouvelleSession, Role } from './service.ts'

// __Host- : le navigateur impose Secure, Path=/ et l'absence de Domain.
const COOKIE = '__Host-session'
const OPTIONS_COOKIE = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const

export function lireJetonSession(req: Request): string | undefined {
  return /(?:^|;\s*)__Host-session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
}

export function poserSession(res: Response, session: NouvelleSession): void {
  res.cookie(COOKIE, session.jeton, { ...OPTIONS_COOKIE, maxAge: session.dureeMs })
}

export function effacerSession(res: Response): void {
  res.clearCookie(COOKIE, OPTIONS_COOKIE)
}

/** Identifie l'appelant sans rien refuser, sauf un jeton de borne invalide. */
export function identifier(service: AuthService): RequestHandler {
  return (req, res, next) => {
    const entete = req.headers.authorization
    if (entete !== undefined) {
      const jeton = /^Bearer ([\w-]+)$/i.exec(entete)?.[1]
      const borne = jeton && service.acteurParJetonBorne(jeton)
      if (!borne) throw new ErreurHttp(401, 'Jeton de borne invalide')
      res.locals.acteur = borne
    } else {
      const jeton = lireJetonSession(req)
      if (jeton) res.locals.acteur = service.acteurParSession(jeton)
    }
    next()
  }
}

export function acteurOptionnel(res: Response): Acteur | undefined {
  return res.locals.acteur as Acteur | undefined
}

/** Renvoie l'acteur s'il a l'un des rôles demandés (tous si aucun n'est précisé). */
export function exigerActeur<R extends Role = Role>(res: Response, ...roles: R[]): Extract<Acteur, { role: R }> {
  const acteur = acteurOptionnel(res)
  if (!acteur) throw new ErreurHttp(401, 'Connexion requise')
  if (roles.length > 0 && !(roles as Role[]).includes(acteur.role)) throw new ErreurHttp(403, 'Accès refusé')
  return acteur as Extract<Acteur, { role: R }>
}

export function exigerRole(...roles: Role[]): RequestHandler {
  return (_req, res, next) => {
    exigerActeur(res, ...roles)
    next()
  }
}
