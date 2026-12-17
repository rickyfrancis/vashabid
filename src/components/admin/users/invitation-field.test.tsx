import { createContext, useContext, useEffect, useReducer } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { emailEnv } from '@/features/account-links/test-support/env'
import { fireEvent, render, screen, waitFor } from '@/test/render'

type Fields = Record<string, { value?: string }>
interface Update {
  path: string
  value: string
}
const form = vi.hoisted(() => ({ context: undefined as unknown }))
vi.mock('@payloadcms/ui', () => ({ useAllFormFields: () => useContext(form.context as typeof FormContext) }))
const FormContext = createContext<[Fields, (update: Update) => void]>([{}, () => {}])
form.context = FormContext

/** Payload's form as far as it matters here: once everything in it is shown, it starts its fields anew. */
function Form({ children, seen }: { children: React.ReactNode; seen: (fields: Fields) => void }) {
  const [fields, change] = useReducer(
    (state: Fields, update: 'anew' | Update) => (update === 'anew' ? {} : { ...state, [update.path]: { value: update.value } }),
    {},
  )
  useEffect(() => change('anew'), [])
  useEffect(() => seen(fields))
  return <FormContext value={[fields, change]}>{children}</FormContext>
}

import { InvitationField } from './invitation-field'

const admin = { accountStatus: 'active', collection: 'users', id: 1, role: 'admin' }
const invited = { accountStatus: 'active', addressConfirmed: false }
const until = '2099-12-24T10:00:00.000Z'
const sent = { createdAt: '2026-12-17T10:00:00.000Z', delivery: 'sent', expiresAt: until }

const seen = vi.fn<(fields: Fields) => void>()

async function show({ data = invited, email = true, link = sent as null | object, making = false, signup = 'invitation', user = admin as object } = {}) {
  vi.stubEnv('SIGNUP', signup)
  if (email) for (const [name, value] of Object.entries(emailEnv(2525))) vi.stubEnv(name, value)
  const findOne = vi.fn(async () => link)
  render(<Form seen={seen}>{await InvitationField({ data, id: making ? undefined : 7, payload: { db: { findOne } }, user } as never)}</Form>)
  return findOne
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('the invitation on an account in the admin area', () => {
  test('says before it is sent again who gets the account with it', async () => {
    await show({ data: { ...invited, email: 'invited@example.com' } as never })

    const warning = screen.getByText(/Whoever reads the mailbox of invited@example\.com can set a new password with it and gets the account/)
    expect(warning.compareDocumentPosition(screen.getByRole('button')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(warning).toHaveTextContent('also when the account is in use already')
  })

  test('says until when the open one works, and can be sent again', async () => {
    const findOne = await show()

    expect(screen.getByRole('region', { name: 'Invitation' })).toHaveTextContent('Sent. The link works until 24 Dec 2099')
    expect(findOne).toHaveBeenCalledWith(expect.objectContaining({ collection: 'account-links' }))

    const fetched = vi.fn(async () => Response.json({ status: 'sent' }))
    vi.stubGlobal('fetch', fetched)
    fireEvent.click(screen.getByRole('button', { name: 'Send the invitation again' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The invitation is sent. An earlier link no longer works.'))
    expect(fetched).toHaveBeenCalledExactlyOnceWith('/api/users/7/invitation', { credentials: 'include', method: 'POST' })
  })

  test.each([
    ['is on its way', { createdAt: new Date().toISOString(), delivery: null, expiresAt: until }, /being sent\. Reload/],
    ['was refused', { ...sent, delivery: 'refused', expiresAt: sent.createdAt }, /Nothing was sent: the mail server did not take the email/],
    ['may not have gone out', { ...sent, delivery: null }, /stopped before the email was confirmed as sent/],
    ['is over', { ...sent, expiresAt: sent.createdAt }, /7 days are over/],
    ['does not exist', null, /No invitation is open/],
  ])('says when it %s', async (_how, link, text) => {
    await show({ link })

    expect(screen.getByRole('region')).toHaveTextContent(text)
    expect(screen.getByRole('region')).not.toHaveTextContent(/The link works until/)
    expect(screen.getByRole('button', { name: 'Send the invitation again' })).toBeEnabled()
  })

  test.each([
    ['failed', /The mail server did not take the email\. Nothing was sent/],
    ['no-email', /no email settings.*Nothing was sent/],
    ['not-open', /in use already, or suspended\. Nothing was sent/],
    ['something-else', /That did not work\. Nothing was sent/],
  ])('says why nothing was sent: %s', async (status, text) => {
    await show()
    vi.stubGlobal('fetch', async () => Response.json({ status }, { status: 502 }))
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text))
  })

  test('says that nothing was sent when the site cannot be reached', async () => {
    await show()
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch')
    })
    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('That did not work'))
  })

  test('says without email settings that nothing was sent, and what to do', async () => {
    await show({ email: false, link: null })

    expect(screen.getByRole('region')).toHaveTextContent(/no email settings, so no invitation was sent.*Change Password/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  test.each([
    ['an account in use', { data: { ...invited, addressConfirmed: true } }],
    ['a suspended account', { data: { ...invited, accountStatus: 'suspended' } }],
    ['a site with open sign-up', { signup: '' }],
    ['an editor', { user: { ...admin, role: 'editor' } }],
  ])('is not there for %s', async (_whom, options) => {
    await show(options)

    expect(screen.queryByRole('region')).toBeNull()
  })
})

describe('the invitation while an admin makes an account', () => {
  test('takes the place of the password', async () => {
    await show({ data: {} as never, making: true })

    expect(screen.getByRole('region')).toHaveTextContent('gets an email with a link to choose their password')
    const { password, ...others } = seen.mock.lastCall?.[0] ?? {}
    expect(password?.value?.length).toBeGreaterThan(30)
    expect(others).toEqual({ 'confirm-password': password })
  })

  test('says beforehand that nothing will be sent without email settings', async () => {
    await show({ data: {} as never, email: false, making: true })

    expect(screen.getByRole('region')).toHaveTextContent(/no email settings, so nothing will be sent.*Change Password/)
  })
})
