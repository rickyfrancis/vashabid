import { afterEach, describe, expect, test, vi } from 'vitest'

import { emailEnv } from '@/features/account-links/test-support/env'
import { fireEvent, render, screen, waitFor } from '@/test/render'

const { dispatchFields } = vi.hoisted(() => ({ dispatchFields: vi.fn() }))
vi.mock('@payloadcms/ui', () => ({ useForm: () => ({ dispatchFields }) }))

import { InvitationField } from './invitation-field'

const admin = { accountStatus: 'active', collection: 'users', id: 1, role: 'admin' }
const invited = { accountStatus: 'active', addressConfirmed: false }
const open = [{ expiresAt: '2026-12-24T10:00:00.000Z' }]

async function show({ data = invited, email = true, links = open as object[], making = false, signup = 'invitation', user = admin as object } = {}) {
  vi.stubEnv('SIGNUP', signup)
  if (email) for (const [name, value] of Object.entries(emailEnv(2525))) vi.stubEnv(name, value)
  const find = vi.fn(async () => ({ docs: links }))
  render(<>{await InvitationField({ data, id: making ? undefined : 7, payload: { find }, user } as never)}</>)
  return find
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  dispatchFields.mockReset()
})

describe('the invitation on an account in the admin area', () => {
  test('says until when the open one works, and can be sent again', async () => {
    const find = await show()

    expect(screen.getByRole('region', { name: 'Invitation' })).toHaveTextContent('Sent. The link works until 24 Dec 2026')
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ collection: 'account-links' }))

    const fetched = vi.fn(async () => Response.json({ status: 'sent' }))
    vi.stubGlobal('fetch', fetched)
    fireEvent.click(screen.getByRole('button', { name: 'Send the invitation again' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The invitation is sent. An earlier link no longer works.'))
    expect(fetched).toHaveBeenCalledExactlyOnceWith('/api/users/7/invitation', { credentials: 'include', method: 'POST' })
  })

  test('says when none is open', async () => {
    await show({ links: [] })

    expect(screen.getByRole('region')).toHaveTextContent('No invitation is open')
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
    await show({ email: false, links: [] })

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
    const filled = dispatchFields.mock.calls.map(([action]) => action)
    expect(filled.map(({ path }) => path)).toEqual(['password', 'confirm-password'])
    expect(filled[0].value).toBe(filled[1].value)
    expect(filled[0].value.length).toBeGreaterThan(30)
  })

  test('says beforehand that nothing will be sent without email settings', async () => {
    await show({ data: {} as never, email: false, making: true })

    expect(screen.getByRole('region')).toHaveTextContent(/no email settings, so nothing will be sent.*Change Password/)
  })
})
