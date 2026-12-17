import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test, vi } from 'vitest'

import { Users } from '../../../collections/Users'
import { accountData, emptiedWithAccount } from '@/features/account/account-data'
import { routing } from '@/features/i18n/routing'
import { SUPPORT_MODE_COOKIE, SUPPORT_MODE_COOKIE_MAX_AGE } from '@/features/i18n/support-mode'
import { LEARNING_OPTIONS_COOKIE, LEARNING_OPTIONS_COOKIE_MAX_AGE } from '@/features/learning-options/options'
import { contentSecurityPolicy } from '@/lib/security-headers'
import { screen, within } from '@/test/render'
import { PrivacyPageContent } from './privacy-page-content'
import { operator, renderIn } from './test-support'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}))

const languages = ['en', 'bn'] as const

/** What the page names in one of its lists, and what it says about each. */
function entries(testId: string): Map<string, string> {
  const list = within(screen.getByTestId(testId))
  const said = list.getAllByRole('definition').map((definition) => definition.textContent ?? '')
  return new Map(list.getAllByRole('term').map((term, index) => [term.textContent ?? '', said[index]]))
}

/** The code of the site, without its tests. */
const siteCode = ['app', 'collections', 'globals', 'src']
  .flatMap((folder) => readdirSync(folder, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name))
  .filter((file) => !/\.test\.tsx?$|test-support|^src\/test\//.test(file))
  .concat('proxy.ts', 'instrumentation.ts')

describe('the cookies in the privacy policy', () => {
  /**
   * Every file that reads or writes cookies or other storage of the browser, and the cookies it can set. A file missing
   * here is new: add the cookie it sets to `siteCookies` and to the texts, then the file here.
   */
  const cookieFiles: Record<string, string[]> = {
    'src/features/auth/cookies.server.ts': ['payload-token'],
    'src/features/i18n/support-mode-provider.tsx': [SUPPORT_MODE_COOKIE],
    'src/features/i18n/support-mode.server.ts': [],
    'src/features/learning-options/learning-setup.server.ts': [LEARNING_OPTIONS_COOKIE],
  }
  const touchesBrowserStorage =
    /\bcookies\(\)|document\.cookie|\.cookies\b|cookieStore|['"]set-cookie|\b(?:localStorage|sessionStorage|indexedDB)\b|navigator\.(?:storage|serviceWorker)/i

  test('are set in known places only', () => {
    expect(siteCode.length).toBeGreaterThan(300)
    expect(siteCode.filter((file) => touchesBrowserStorage.test(readFileSync(file, 'utf8'))).sort()).toEqual(
      Object.keys(cookieFiles).sort(),
    )
  })

  /** The cookies the installed Payload has: their names start with `cookiePrefix`, which is `payload` here. */
  function payloadCookies(): string[] {
    const names = new Set<string>()
    for (const name of ['payload', '@payloadcms/next', '@payloadcms/ui']) {
      const folder = join(realpathSync(`node_modules/${name}`), 'dist')
      for (const file of readdirSync(folder, { recursive: true }).map(String)) {
        if (!file.endsWith('.js')) continue
        for (const [, suffix] of readFileSync(join(folder, file), 'utf8').matchAll(/cookiePrefix[^`}]*\}(-[\w-]+)`/g)) {
          names.add(`payload${suffix}`)
        }
      }
    }
    return [...names]
  }

  test.each(languages)('are all there, with what each is for (%s)', (locale) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)

    const { localeCookie } = routing
    const set = [...Object.values(cookieFiles).flat(), ...payloadCookies(), localeCookie ? (localeCookie as { name: string }).name : []].flat()
    const named = entries('cookies')
    expect([...named.keys()].sort()).toEqual([...new Set(set)].sort())
    for (const [name, text] of named) expect(text.length, name).toBeGreaterThan(40)
  })

  test('have the lifetime the code gives them', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    const named = entries('cookies')

    expect(named.get('payload-token')).toContain('7 days')
    expect((Users.auth as { tokenExpiration: number }).tokenExpiration).toBe(7 * 24 * 60 * 60)

    const year = 365 * 24 * 60 * 60
    expect([SUPPORT_MODE_COOKIE_MAX_AGE, LEARNING_OPTIONS_COOKIE_MAX_AGE, (routing.localeCookie as { maxAge: number }).maxAge]).toEqual([year, year, year])
    for (const name of [SUPPORT_MODE_COOKIE, LEARNING_OPTIONS_COOKIE, 'NEXT_LOCALE']) expect(named.get(name)).toContain('1 year')
  })
})

describe('the other sites in the privacy policy', () => {
  /** Every outside host the browser may contact: the content security policy names them, and blocks the rest. */
  const contacted = (['site', 'admin'] as const)
    .flatMap((area) => contentSecurityPolicy(area, { development: false, nonce: 'n' }).split('; '))
    .flatMap((directive) => directive.split(' ').slice(1))
    .filter((source) => !source.startsWith("'") && !['blob:', 'data:'].includes(source))
    .map((source) => (URL.canParse(source) ? new URL(source).host || source : source))

  test.each(languages)('are all there, with when the browser contacts them (%s)', (locale) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)

    const named = entries('outside-hosts')
    expect([...named.keys()].sort()).toEqual([...new Set(contacted)].sort())
    for (const [host, text] of named) expect(text.length, host).toBeGreaterThan(40)
  })
})

describe('the account data in the privacy policy', () => {
  /** What the page says of each collection with data of an account. A collection missing here needs its place in the texts. */
  const said: Record<string, RegExp> = {
    'account-links': /links we sent you by email/,
    'exercise-results': /exercise results/,
    feedback: /reports/i,
    'grammar-done-marks': /grammar topics you marked as done/,
    'learner-hooks': /memory hooks/,
    'learner-profiles': /what you told us about your learning/i,
    'progress-snapshots': /progress of each day/,
    'read-marks': /sentences you marked as read/,
    'review-cards': /review cards/,
    'review-logs': /each answer you gave in a review/,
    vocabulary: /vocabulary/,
  }
  // Editors' and admins' work in the admin area, not a learner's data.
  const editorial = ['import-conflicts', 'payload-locked-documents', 'payload-preferences']

  test('names every collection that holds some', () => {
    const collections = new Set<string>([...accountData, ...emptiedWithAccount].map(({ collection }) => collection))
    expect([...collections].sort()).toEqual([...Object.keys(said), ...editorial].sort())

    const { container } = renderIn('en', <PrivacyPageContent operator={null} />)
    for (const text of Object.values(said)) expect(container).toHaveTextContent(text)
  })

  test('says that deletion leaves copies in backups, and what becomes of reports', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    expect(screen.getByText(/Copies in backups remain until those backups are replaced/)).toBeInTheDocument()
    expect(screen.getByText(/Reports you sent while signed in stay, without the link to your account/)).toBeInTheDocument()
  })
})

describe('the privacy policy', () => {
  test('names the operator as responsible, and says whom to write to', () => {
    renderIn('en', <PrivacyPageContent operator={operator} />)
    expect(within(screen.getByRole('region', { name: 'Who is responsible' })).getByText('Erika Mustermann')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Your rights' })).getByRole('link', { name: 'contact@example.com' })).toBeInTheDocument()
  })

  test.each([
    ['en', 'The operator of this site has not entered their name, address and email address yet.'],
    ['bn', 'এই সাইটের পরিচালনাকারী এখনও নাম, ঠিকানা ও ইমেইল ঠিকানা দেননি।'],
  ] as const)('says that the details are missing (%s)', (locale, missing) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(screen.getByText(missing)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /@/ })).not.toBeInTheDocument()
  })

  test('lists the rights and leads to the settings', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    const rights = within(screen.getByRole('region', { name: 'Your rights' }))
    const listed = rights.getAllByRole('listitem').map((item) => item.textContent ?? '')
    for (const right of ['Access', 'Correction', 'Deletion', 'Portability', 'Objection', 'Complaint']) {
      expect(listed.filter((text) => text.startsWith(right)), right).toHaveLength(1)
    }
    expect(rights.getByRole('link', { name: 'settings' })).toHaveAttribute('href', '/settings')
  })
})
