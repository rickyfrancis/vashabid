// @vitest-environment node
import type { Payload } from 'payload'
import { afterEach, beforeEach, expect, test } from 'vitest'

import { catchMail } from '@/test/mail-catcher'
import { emailAdapter } from './adapter'
import type { EmailSettings } from './settings'

let mail: Awaited<ReturnType<typeof catchMail>>

beforeEach(async () => {
  mail = await catchMail()
})
afterEach(() => mail.close())

const message = { html: '<p>নমস্কার</p>', subject: 'আপনার পাসওয়ার্ড', text: 'নমস্কার', to: 'learner@example.com' }

async function send(security: EmailSettings['smtp']['security']) {
  const adapter = await emailAdapter({
    from: { address: 'noreply@example.com', name: 'Vashabid, the app' },
    siteUrl: 'https://www.example.com',
    smtp: { host: '127.0.0.1', password: 'secret', port: mail.port, security, user: 'mailer' },
  })
  return adapter({ payload: {} as Payload }).sendEmail(message)
}

test('sends text and HTML in any script, from the configured sender', async () => {
  await send('none')

  const [email] = await mail.to('learner@example.com')
  expect(email).toMatchObject({ from: 'noreply@example.com', html: message.html, subject: message.subject, to: ['learner@example.com'] })
  expect(email.text.trim()).toBe(message.text)
  expect(email.headers.from).toBe('"Vashabid, the app" <noreply@example.com>')
})

test.each(['starttls', 'tls'] as const)('sends nothing to a server without encryption when it is required (%s)', async (security) => {
  await expect(send(security)).rejects.toThrow()

  expect(mail.emails).toEqual([])
})
