import { APIError } from 'payload'

/**
 * Refuses a write with a message its sender reads, in the admin and over
 * REST. Not a `ValidationError`: in a production build Payload's answer names
 * only the invalid field and drops the message (the build holds the error's
 * class twice, so Payload does not recognise the one a hook throws).
 */
export function refuse(message: string): never {
  throw new APIError(message, 400, null, true)
}
