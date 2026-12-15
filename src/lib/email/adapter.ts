import { nodemailerAdapter } from '@payloadcms/email-nodemailer'

import type { EmailSettings } from './settings'

/** How long a mail server may keep a connection waiting, in milliseconds. Nodemailer's own limits go up to 10 minutes. */
const PATIENCE = 15_000

/** Payload's email adapter for these settings. It does not call the mail server before the first email. */
export function emailAdapter({ from, smtp }: EmailSettings) {
  return nodemailerAdapter({
    defaultFromAddress: from.address,
    // The adapter writes it in front of the address as it is, and a name may hold a comma.
    defaultFromName: `"${from.name}"`,
    skipVerify: true,
    transportOptions: {
      auth: { pass: smtp.password, user: smtp.user },
      connectionTimeout: PATIENCE,
      disableFileAccess: true,
      disableUrlAccess: true,
      greetingTimeout: PATIENCE,
      host: smtp.host,
      ignoreTLS: smtp.security === 'none',
      port: smtp.port,
      requireTLS: smtp.security === 'starttls',
      secure: smtp.security === 'tls',
      socketTimeout: PATIENCE,
    },
  })
}
