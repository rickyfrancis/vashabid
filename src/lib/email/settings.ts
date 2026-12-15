import { z } from 'zod'

export interface EmailSettings {
  from: { address: string; name: string }
  /** The origin every link in an email starts with. */
  siteUrl: string
  smtp: {
    host: string
    password: string
    port: number
    /** TLS from the first byte, TLS after `STARTTLS` (or no email), or none: a mail catcher on this machine. */
    security: 'none' | 'starttls' | 'tls'
    user: string
  }
}

const names = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'EMAIL_FROM', 'EMAIL_FROM_NAME', 'SITE_URL'] as const

/** The port on which a mail server speaks TLS at once. */
const TLS_PORT = 465

/**
 * The email settings in these environment variables; null when none is set: then Vashabid sends no email and shows
 * nothing that needs one.
 *
 * All or none: a half-filled set is a mistake and must not be read as "no email". No message repeats a value, as one
 * of them is a password.
 */
export function parseEmailSettings(env: Record<string, string | undefined> = process.env): EmailSettings | null {
  const value = Object.fromEntries(names.map((name) => [name, env[name]?.trim() ?? ''])) as Record<(typeof names)[number], string>
  const missing = names.filter((name) => value[name] === '')

  if (missing.length === names.length) return null
  if (missing.length > 0) {
    throw new Error(
      `The email settings are incomplete, missing: ${missing.join(', ')}. Set all of ${names.join(', ')}, or none of ` +
        'them to run without email.',
    )
  }

  const host = value.SMTP_HOST.toLowerCase()
  if (!/^(?:[a-z\d_-]+(?:\.[a-z\d_-]+)*|[\da-f:.]*:[\da-f:.]*:[\da-f:.]*)$/.test(host)) {
    throw invalid('SMTP_HOST', 'a host name or an IP address, without port')
  }
  const port = /^\d{1,5}$/.test(value.SMTP_PORT) ? Number(value.SMTP_PORT) : 0
  if (port < 1 || port > 65_535) throw invalid('SMTP_PORT', 'a port number, such as 587 or 465')
  if (!z.email().safeParse(value.EMAIL_FROM).success) throw invalid('EMAIL_FROM', 'one email address, such as noreply@example.com')
  if (/["\\<>\p{Cc}]/u.test(value.EMAIL_FROM_NAME)) {
    throw invalid('EMAIL_FROM_NAME', 'a name without quotation marks, backslashes, angle brackets and line breaks')
  }

  return {
    from: { address: value.EMAIL_FROM, name: value.EMAIL_FROM_NAME },
    siteUrl: siteOrigin(value.SITE_URL),
    smtp: {
      host,
      password: env.SMTP_PASSWORD ?? '',
      port,
      security: port === TLS_PORT ? 'tls' : isThisMachine(host) ? 'none' : 'starttls',
      user: value.SMTP_USER,
    },
  }
}

/** Whoever holds a link can use it, so the pages it opens have to come over HTTPS. */
function siteOrigin(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : null
  const secure = url?.protocol === 'https:' || (url?.protocol === 'http:' && isThisMachine(url.hostname))

  if (!url || !secure || url.href !== `${url.origin}/`) {
    throw invalid('SITE_URL', "the site's public address without a path, such as https://www.example.com; http:// only for localhost")
  }
  return url.origin
}

function isThisMachine(host: string): boolean {
  return host === 'localhost' || host === '::1' || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host)
}

function invalid(name: (typeof names)[number], expected: string) {
  return new Error(`${name} is not valid. Write ${expected}.`)
}
