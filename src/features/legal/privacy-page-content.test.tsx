import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, test, vi } from 'vitest'

import { Users } from '../../../collections/Users'
import { accountData, emptiedWithAccount } from '@/features/account/account-data'
import { LOGIN_RATE_LIMIT_WINDOW_MS, SIGNUP_RATE_LIMIT_WINDOW_MS } from '@/features/auth/constants'
import { sessionRules } from '@/features/auth/sign-in-rules'
import { FEEDBACK_RATE_LIMIT_WINDOW_MS } from '@/features/feedback/constants'
import { routing } from '@/features/i18n/routing'
import { SUPPORT_MODE_COOKIE, SUPPORT_MODE_COOKIE_MAX_AGE } from '@/features/i18n/support-mode'
import { LEARNING_OPTIONS_COOKIE, LEARNING_OPTIONS_COOKIE_MAX_AGE } from '@/features/learning-options/options'
import { API_RATE_LIMIT_WINDOW_MS } from '@/lib/api-limits/limits'
import { KEPT_DAYS } from '@/features/exam-area/writing/letter-backup'
import { SOUND_DAYS } from '@/features/exam-area/speaking/practice/steps'
import { SAMPLE_DAYS } from '@/features/voice-samples/steps'
import { banglaCollections } from '@/lib/content/bangla-texts'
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
   * Every file that reads or writes cookies or other storage of the browser, and the cookie of each write in it. A file
   * or a write missing here is new: add its cookie to `siteCookies` and to the texts, then here.
   */
  const cookieFiles: Record<string, string[]> = {
    'src/features/auth/cookies.server.ts': ['payload-token', 'payload-token'],
    // Reads only: whether the session is a day old, so that the page asks for it to go on (#166).
    'src/features/auth/session.server.ts': [],
    // No cookie: a letter that is not saved yet, which the policy names beside the cookies (#140).
    'src/features/exam-area/writing/letter-backup.ts': [],
    // No cookie of its own: the installable app (#169) reads the language cookie for the names of its shortcuts, keeps the
    // pages and files of the account in the cache of its service worker, and what could not be sent in IndexedDB.
    'app/manifest.ts': [],
    'src/features/installable-app/app-runtime.tsx': [],
    'src/features/installable-app/outbox/browser-outbox.ts': [],
    'src/features/installable-app/outbox/idb-store.ts': [],
    // No cookie: under exam conditions, that a recording has begun to play, until the site has stored it too (#146).
    'src/features/exam-area/listening/listening-screen.tsx': [],
    // No cookie: the same in a mock exam's Hören (#151), and which recording played when the page went (#166).
    'src/features/exam-area/mock/mock-screen.tsx': [],
    // No cookie: whether a study letter is read point by point or in full, on this device (#195).
    'src/features/exam-area/study/boot.ts': [],
    'src/features/exam-area/study/view.ts': [],
    // No cookie: what a learner writes in the Write mode of a study letter, on this device only (#196).
    'src/features/exam-area/study/modes/draft.ts': [],
    // Theme, mode and text size (#168): the server action writes them, the script in the head copies the account's choice.
    'src/features/design/actions.ts': ['vb-theme', 'vb-mode', 'vb-text', 'vb-design'],
    'src/features/design/boot-script.ts': ['vb-theme'],
    'src/features/design/forget.server.ts': [],
    'src/features/design/preferences.server.ts': [],
    'src/features/design/rollout.server.ts': [],
    'src/features/i18n/support-mode-provider.tsx': [SUPPORT_MODE_COOKIE],
    'src/features/i18n/support-mode.server.ts': [],
    'src/features/learning-options/learning-setup.server.ts': [LEARNING_OPTIONS_COOKIE],
    'src/lib/private-installation/member.ts': [],
  }
  const touchesBrowserStorage =
    /\bcookies\(\)|document\.cookie|\.cookies\b|cookieStore|['"`]set-cookie|\b(?:localStorage|sessionStorage|indexedDB)\b|navigator\.(?:storage|serviceWorker)/i

  test('are set in known places only', () => {
    expect(siteCode.length).toBeGreaterThan(300)
    expect(siteCode.filter((file) => touchesBrowserStorage.test(readFileSync(file, 'utf8'))).sort()).toEqual(
      Object.keys(cookieFiles).sort(),
    )
  })

  /** The cookie behind each name, function or constant that the code gives to a write. */
  const cookieOf: Record<string, string> = {
    LEARNING_OPTIONS_COOKIE,
    generateExpiredPayloadCookie: 'payload-token',
    generatePayloadCookie: 'payload-token',
    serializeSupportModeCookie: SUPPORT_MODE_COOKIE,
    themeCookie: 'vb-theme',
    modeCookie: 'vb-mode',
    textSizeCookie: 'vb-text',
    viewOldCookie: 'vb-design',
    // The script in the head: one write in a loop over the three cookies of the look (vb-theme, vb-mode, vb-text).
    "k+'='+c[k]+'": 'vb-theme',
  }

  /** The cookie of each write in this code; what it says instead where the test can't tell the name. */
  function cookieWrites(code: string): string[] {
    const statements = code.replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, '')
    return [...statements.matchAll(/document\W+cookie\W*?=(?!=)\s*([^(;\n]+)|\b(?:set|append)\b\W*?\(\s*([^,)]+)|\b(?:set|append)\b/g)].map(
      ({ 0: write, 1: assigned, 2: argument, index }) => {
        const name = (assigned ?? argument ?? write).trim()
        // `cookie.name`: what made `cookie`, last before here.
        const variable = /^(\w+)\.name$/.exec(name)?.[1]
        const maker = variable && [...statements.slice(0, index).matchAll(new RegExp(`\\b${variable} = (\\w+)\\(`, 'g'))].at(-1)?.[1]
        return cookieOf[maker || name] ?? `unknown: ${name}`
      },
    )
  }

  test.each(Object.entries(cookieFiles))('are the known ones in each write of %s', (file, cookies) => {
    expect(cookieWrites(readFileSync(file, 'utf8'))).toEqual(cookies)
  })

  test.each([
    ["store.set('tracker', '1')", "unknown: 'tracker'"],
    ["store.set({ name: 'tracker', value: '1' })", "unknown: { name: 'tracker'"],
    ['store.set(name, value)', 'unknown: name'],
    ["const cookie = generatePayloadCookie()\nstore.set(cookie.name + '-seen', '1')", "unknown: cookie.name + '-seen'"],
    ['const other = makeCookie()\nstore.set(other.name, other.value)', 'unknown: other.name'],
    ["const { set } = await cookies()", 'unknown: set'],
    ["document.cookie = 'tracker=1'", "unknown: 'tracker=1'"],
    ["document['cookie'] = `tracker=${id}`", 'unknown: `tracker=${id}`'],
  ])('are recognised as unknown in %s', (code, found) => {
    expect(cookieWrites(code)).toEqual([found])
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

    // Renewed at most once a day while it is used (#166).
    expect(named.get('payload-token')).toContain('renewed at most once a day while you use the site')
    expect(named.get('payload-token')).toContain('30 days')
    expect((Users.auth as { tokenExpiration: number }).tokenExpiration).toBe(30 * 24 * 60 * 60)
    // And it ends 90 days after signing in, however it is used.
    expect(named.get('payload-token')).toContain('ends 90 days after you signed in at the latest: then you sign in again')
    expect(sessionRules.signInAgainAfterSeconds).toBe(90 * 24 * 60 * 60)

    const year = 365 * 24 * 60 * 60
    expect([SUPPORT_MODE_COOKIE_MAX_AGE, LEARNING_OPTIONS_COOKIE_MAX_AGE, (routing.localeCookie as { maxAge: number }).maxAge]).toEqual([year, year, year])
    for (const name of [SUPPORT_MODE_COOKIE, LEARNING_OPTIONS_COOKIE, 'NEXT_LOCALE']) expect(named.get(name)).toContain('1 year')
  })
})

describe('the limits in the privacy policy', () => {
  test.each([
    ['en', 'Such a request counts for a limited time, normally up to an hour.'],
    ['bn', 'এমন একটি অনুরোধ সীমিত সময়ের জন্য গোনা হয়, সাধারণত সর্বোচ্চ এক ঘণ্টা।'],
  ] as const)('promise no fixed time, as the settings can change it (%s)', (locale, sentence) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(sentence)
  })

  test.each([
    ['en', 'how often one visitor can sign up, try to sign in, send a report, ask for an email or use the programming interface (API)'],
    ['bn', 'একজন ব্যবহারকারী কতবার সাইন আপ করতে, সাইন ইন করার চেষ্টা করতে, রিপোর্ট পাঠাতে, ইমেইল চাইতে বা প্রোগ্রামিং ইন্টারফেস (API) ব্যবহার করতে পারেন'],
  ] as const)('name all that is limited for each visitor (%s)', (locale, sentence) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(sentence)
  })

  test('are an hour or less without settings', () => {
    const hour = 60 * 60 * 1000
    const windows = [SIGNUP_RATE_LIMIT_WINDOW_MS, LOGIN_RATE_LIMIT_WINDOW_MS, FEEDBACK_RATE_LIMIT_WINDOW_MS, API_RATE_LIMIT_WINDOW_MS]
    for (const time of windows) {
      expect(time).toBeLessThanOrEqual(hour)
    }
  })
})

describe('the service providers in the privacy policy', () => {
  test.each(languages)('do not include the maker of Payload, who gets no reports (%s)', (locale) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).not.toHaveTextContent('Payload')
  })
})

describe('the other sites in the privacy policy', () => {
  /** Every outside host the browser may contact: the content security policy names them, and blocks the rest. */
  // A page with a policy of its own, the answer sheet with its video (#257), is asked for by its address.
  const contacted = (
    [['site', ''], ['admin', ''], ['site', '/en/exams/dtz-b1/practise/sheets/1']] as const
  )
    .flatMap(([area, pathname]) => contentSecurityPolicy(area, { development: false, nonce: 'n', pathname }).split('; '))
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
    'exam-conversation-turns': /your conversations with the AI partner, turn by turn, with whether you said a turn aloud/,
    'exam-attempts': /speaking tasks you finished, your answers to exam tasks with when you began, gave each answer and ended, when a recording began to play, and what was right, and the points of practice exams you entered/,
    'exam-profiles': /your exam date, your minutes a day for it, whether new words come from the exam word list.*whether you get the weekly email/,
    'exam-outside-tests': /the tests from outside this site that you did on an answer sheet, each with its link or book name, its name and the right answers you marked/,
    'exam-dictations': /the sentences of listening tasks you wrote down as dictation, with what was right/,
    'exam-study-marks': /the study letters you marked as studied/,
    'exam-study-attempts': /the letters you wrote after a study letter and had checked by AI, with their corrections and points/,
    'ai-consents': /when you agreed that your texts and pictures go to an AI provider and when you withdrew that/,
    'ai-usage': /for each request its day, its purpose, the provider and its AI model, its size, its cost and how it ended, but never its content/,
    'exam-handwritings': /what the AI read in them/,
    'exam-letter-photos': /the photos of letters you wrote by hand, until you hand the letter in and 7 days at most/,
    'exam-recordings': /your spoken answers to speaking tasks with their transcript as you corrected it/,
    'exam-speaking-answers': /when you asked for feedback on them, and their grades/,
    'exam-submissions': /the letters you write for the exam with your notes, and their grades/,
    'exercise-results': /exercise results/,
    feedback: /reports/i,
    'grammar-done-marks': /grammar topics you marked as done/,
    'learner-hooks': /memory hooks/,
    'learner-profiles': /what you told us about your learning/i,
    'progress-snapshots': /progress of each day/,
    'read-marks': /sentences you marked as read/,
    'review-cards': /review cards/,
    'review-logs': /each answer you gave in a review/,
    'shadowed-sentences': /sentences you shadowed on each day and how hard you found them/,
    vocabulary: /vocabulary/,
    'voice-samples': /voice samples you sent/,
  }
  // Editors' and admins' work in the admin area, not a learner's data.
  // A reviewer of Bangla (#43) is one of them too.
  const editorial = ['import-conflicts', 'payload-locked-documents', 'payload-preferences', ...banglaCollections]

  test('names every collection that holds some', () => {
    const collections = new Set<string>([...accountData, ...emptiedWithAccount].map(({ collection }) => collection))
    expect([...collections].sort()).toEqual([...Object.keys(said), ...editorial].sort())

    const { container } = renderIn('en', <PrivacyPageContent operator={null} />)
    for (const text of Object.values(said)) expect(container).toHaveTextContent(text)
  })

  test.each([
    ['en', /your answer sheets with your answers and points.*the name, first name, birth date, test centre and town you type for the head of the sheet, and which look you chose/],
    ['bn', /আপনার উত্তরপত্র.*উত্তরপত্রের মাথায় লেখার জন্য আপনি যে নাম, প্রথম নাম, জন্মতারিখ, পরীক্ষাকেন্দ্র ও শহর লেখেন/],
  ] as const)('names the answer sheet and the details saved for its head (%s, #256)', (locale, saved) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(saved)
  })

  test.each([
    ['en', /a weekly email in the exam settings.*never holds your answers, letters or transcripts.*off until you switch it on/],
    ['bn', /সাপ্তাহিক ইমেইল চালু করতে পারেন.*উত্তর, চিঠি বা লেখা রূপ কখনো থাকে না/],
  ] as const)('names the weekly email (%s, #161)', (locale, weekly) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(weekly)
  })

  test.each([
    ['en', 'the parts of the site an admin switched on for you', /invitation.*\(it works for 7 days\)/, 'they entered your name and email address'],
    ['bn', 'সাইটের যেসব অংশ কোনো অ্যাডমিন আপনার জন্য চালু করেছেন', /আমন্ত্রণ.*৭ দিন কাজ করে/, 'আপনার নাম ও ইমেইল ঠিকানা তিনিই দিয়েছেন'],
  ] as const)('covers features and invitations (%s)', (locale, features, invitation, source) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(features)
    expect(container).toHaveTextContent(invitation)
    expect(container).toHaveTextContent(source)
  })

  test('says that deletion leaves copies in backups, and what becomes of reports', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    const account = screen.getByRole('region', { name: 'When you have an account' })
    expect(account).toHaveTextContent(/Copies in backups remain until those backups are replaced/)
    expect(account).toHaveTextContent(/Reports you sent while signed in stay, without the link to your account/)
  })
})

describe('the AI in the privacy policy (#140)', () => {
  test.each([
    ['en', 'When an AI reads your texts', [/Anthropic/, /your letter and the exam task/, /photos of its pages go to Anthropic too, only to be read into text/, /not your name, your email address or your account/, /grade/, /stored in the USA/, /within 30 days/, /up to 2 years/, /not used to train/, /only if you agreed/, /settings/]],
    ['bn', 'যখন AI আপনার লেখা পড়ে', [/Anthropic/, /পাতাগুলোর ছবিও Anthropic-এর কাছে পাঠানো হয়, শুধু লেখাটি পড়ার জন্য/, /যুক্তরাষ্ট্রে/, /৩০ দিনের মধ্যে/, /২ বছর/, /সেটিংসে/]],
  ] as const)('names the provider, what is sent, why, where to and for how long (%s)', (locale, name, said) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)
    const part = screen.getByRole('region', { name })
    for (const text of said) expect(part).toHaveTextContent(text)
  })

  test.each([
    ['en', [/a letter you are writing, as long as it is not saved on the site/, /for your account only/, /30 days after you last changed it/, /after you sign out/, /that the recording of a listening task under exam conditions has begun to play, until the site has stored that too/, /which recording of a mock exam was playing when you left its page, until you open that mock exam again/]],
    ['bn', [/যে চিঠি লিখছেন/, /৩০ দিন/, /সাইন আউট/, /রেকর্ডিং বাজানো শুরু হয়েছে/, /পাতা ছেড়ে যাওয়ার সময় মক পরীক্ষার কোন রেকর্ডিং বাজছিল \(সেই মক পরীক্ষা আবার না খোলা পর্যন্ত\)/]],
  ] as const)('says what stays in the browser meanwhile (%s)', (locale, said) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    for (const text of said) expect(container).toHaveTextContent(text)
    expect(KEPT_DAYS).toBe(30)
  })
})

describe('the microphone in the privacy policy', () => {
  test('has its own part: asked for only to record, the recording never sent or stored', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    const part = screen.getByRole('region', { name: 'When you record yourself' })
    expect(part).toHaveTextContent(/only on the shadowing page and, if exam practice is switched on for your account, on the pages for voice samples and for answering speaking tasks alone/)
    expect(part).toHaveTextContent(/asks for the microphone only when you choose to record/)
    expect(part).toHaveTextContent(/neither sent nor stored/)
  })

  test.each([
    ['en', 'When you send voice samples', [/only when you have agreed and press “Send recording”/, /test how well speech recognition understands/, /Only you and admins can listen/, /no other service/, /deleted 30 days after you sent/, /at any time on that page/, /date you agreed/, /withdraw/]],
    ['bn', 'যখন কণ্ঠের নমুনা পাঠান', [/সম্মতি/, /৩০ দিন/, /অ্যাডমিন/]],
  ] as const)('says what becomes of voice samples (%s)', (locale, name, said) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)
    const part = screen.getByRole('region', { name })
    for (const text of said) expect(part).toHaveTextContent(text)
    expect(SAMPLE_DAYS).toBe(30)
  })

  test('has it in Bangla too', () => {
    renderIn('bn', <PrivacyPageContent operator={null} />)
    expect(screen.getByRole('region', { name: 'যখন নিজের কণ্ঠ রেকর্ড করেন' })).toHaveTextContent(/মাইক্রোফোন/)
  })
})

describe('what the learner sees without a speech service, and signing in from a mail link (#170)', () => {
  test.each([
    ['en', 'When you answer speaking tasks aloud', /Without speech recognition you can record yourself, listen back and compare with the model answer\. That recording stays on your device and is not sent\./],
    ['bn', 'যখন কথা বলার টাস্কের উত্তর জোরে বলেন', /রেকর্ডিংটি আপনার ডিভাইসেই থাকে, কোথাও পাঠানো হয় না/],
  ] as const)('says that the recording stays on the device (%s)', (locale, name, said) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(screen.getByRole('region', { name })).toHaveTextContent(said)
  })

  test.each([
    ['en', /Setting a password with the link of an invitation or of a reset also signs you in on that device\./],
    ['bn', /আমন্ত্রণ বা নতুন পাসওয়ার্ডের লিংক দিয়ে পাসওয়ার্ড দিলে সেই ডিভাইসে আপনি সাইন ইনও হয়ে যান/],
  ] as const)('says that setting a password from a link signs in (%s)', (locale, said) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(said)
  })
})

describe('speaking tasks answered alone in the privacy policy (#149)', () => {
  test.each([
    ['en', 'When you answer speaking tasks aloud', [/our own speech recognition/, /faster-whisper/, /on our server/, /no other service/, /deleted as soon as you confirm/, /7 days after you sent it at the latest/, /The transcript stays/, /Only the text you confirmed goes to the AI/, /never the sound/]],
    ['bn', 'যখন কথা বলার টাস্কের উত্তর জোরে বলেন', [/faster-whisper/, /৭ দিন/, /সার্ভারে/]],
  ] as const)('names the speech-to-text service, that the sound stays on our server and its 7 days (%s)', (locale, name, said) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)
    const part = screen.getByRole('region', { name })
    for (const text of said) expect(part).toHaveTextContent(text)
    expect(SOUND_DAYS).toBe(7)
  })

  test('the AI part says that the turns of a conversation with the AI partner go to it as text, never as sound (#155)', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    const part = screen.getByRole('region', { name: 'When an AI reads your texts' })
    expect(part).toHaveTextContent(/talk with you as your partner in speaking tasks of Teil 3/)
    expect(part).toHaveTextContent(/each turn of the conversation as text, the turns you typed and those you said as you corrected them, never their sound/)
  })

  test('a turn said to the AI partner is recorded and written down like a spoken answer (#155)', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    expect(screen.getByRole('region', { name: 'When you answer speaking tasks aloud' })).toHaveTextContent(/and the turns you say to the AI partner/)
  })

  test('the AI part says that spoken answers are sent as confirmed text', () => {
    renderIn('en', <PrivacyPageContent operator={null} />)
    expect(screen.getByRole('region', { name: 'When an AI reads your texts' })).toHaveTextContent(/the text of your spoken answers as you confirmed it, never their sound/)
  })
})

describe('the privacy policy', () => {
  test.each([
    ['en', 'You can read the German content without an account.', 'This site is only for people with an account.'],
    ['bn', 'জার্মান বিষয়বস্তু পড়তে অ্যাকাউন্ট লাগে না।', 'এই সাইট শুধু যাঁদের অ্যাকাউন্ট আছে তাঁদের জন্য।'],
  ] as const)('says who can read the site (%s)', (locale, everybody, members) => {
    const { container, unmount } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(everybody)
    expect(container).not.toHaveTextContent(members)
    unmount()

    vi.stubEnv('MEMBERS_ONLY', 'true')
    const { container: closed } = renderIn(locale, <PrivacyPageContent operator={null} />)
    vi.unstubAllEnvs()
    expect(closed).toHaveTextContent(members)
    expect(closed).not.toHaveTextContent(everybody)
  })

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

describe('the video and the location of an answer sheet in the privacy policy (#257)', () => {
  test.each([
    ['en', [/only when you tap play on the video of an answer sheet, or replay on its score/, /for embedded videos: the same tap on play or replay/, /may store data in your browser/, /our server asks YouTube for the video’s title.*the video’s address and nothing about you/]],
    ['bn', [/উত্তরপত্রের ভিডিওতে চালানোর বোতামে, বা স্কোরে আবার শোনার বোতামে চাপ দিলেই/, /চালানো বা আবার শোনার সেই একই চাপে/, /আমাদের সার্ভার ইউটিউবের কাছে ভিডিওটির শিরোনাম চায়/]],
  ] as const)('names YouTube, with when it is contacted and by whom (%s)', (locale, said) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    for (const text of said) expect(container).toHaveTextContent(text)
  })

  test.each([
    ['en', 'When you use your location', [/only when you tap “Use my location”/, /rounds your position to about 1 km/, /neither stored nor logged/, /given to nobody else/]],
    ['bn', 'যখন আপনার অবস্থান ব্যবহার করেন', [/“আমার অবস্থান ব্যবহার করুন” বোতামে চাপ দিলেই/, /১ কিলোমিটার/, /জমা রাখা হয় না, কোনো লগেও লেখা হয় না/]],
  ] as const)('says what becomes of the position (%s)', (locale, name, said) => {
    renderIn(locale, <PrivacyPageContent operator={null} />)
    const part = screen.getByRole('region', { name })
    for (const text of said) expect(part).toHaveTextContent(text)
  })

  test.each([
    ['en', /for a video, the moment in it at which you gave each answer/],
    ['bn', /ভিডিওর ক্ষেত্রে প্রতিটি উত্তর ভিডিওর কোন সময়ে দিয়েছেন/],
  ] as const)('names the moment in the video that is kept with an answer (%s)', (locale, saved) => {
    const { container } = renderIn(locale, <PrivacyPageContent operator={null} />)
    expect(container).toHaveTextContent(saved)
  })
})
