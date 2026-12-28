/** Erreur dont le message est destiné au client. */
export class ErreurHttp extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
