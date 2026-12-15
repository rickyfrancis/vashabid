import type { Payload } from 'payload'

import { realPayload } from '@/lib/worter-import/test-support/real-payload'
import { catchMail, type CaughtEmail } from '@/test/mail-catcher'
import type { AccountLinkService } from '../service'

export const NEW_PASSWORD = 'another-long-password'

/** The settings of a site whose emails go to a catcher on this port. */
export const emailEnv = (port: number, siteUrl = 'https://www.example.com') => ({
  EMAIL_FROM: 'noreply@example.com',
  EMAIL_FROM_NAME: 'Vashabid',
  SITE_URL: siteUrl,
  SMTP_HOST: '127.0.0.1',
  SMTP_PASSWORD: 'smtp-secret',
  SMTP_PORT: String(port),
  SMTP_USER: 'mailer',
})

export interface AccountLinksApp {
  close: () => Promise<void>
  mail: Awaited<ReturnType<typeof catchMail>>
  payload: Payload
  service: AccountLinkService
}

/** The service on a Payload with a database of its own, sending to a mail catcher. Limits are out of the way. */
export async function accountLinksApp(suffix: string): Promise<AccountLinksApp> {
  const mail = await catchMail()
  // Read when the Payload config is loaded.
  Object.assign(process.env, emailEnv(mail.port), {
    EMAIL_LIMIT_PER_ADDRESS: '1000',
    EMAIL_LIMIT_PER_DAY: '1000',
    EMAIL_LIMIT_PER_VISITOR: '1000',
  })
  const { close, payload } = await realPayload(suffix)
  const { AccountLinkService } = await import('../service')
  return {
    close: async () => {
      await close()
      await mail.close()
    },
    mail,
    payload,
    service: new AccountLinkService(),
  }
}

/** The one address in an email. */
export function linkIn({ text }: CaughtEmail): string {
  const links = text.match(/https?:\S+/g) ?? []
  if (links.length !== 1) throw new Error(`Expected one link, found ${links.length}`)
  return links[0]
}

export const tokenIn = (email: CaughtEmail) => new URL(linkIn(email)).searchParams.get('token') ?? ''
