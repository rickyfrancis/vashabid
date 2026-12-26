// @vitest-environment jsdom
import { readFileSync } from 'node:fs'

import { cleanup, act, fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import messages from '../../../messages/en.json'

const { pathname } = vi.hoisted(() => ({ pathname: { current: '/' } }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a data-client-navigation href={String(href)} {...props}>
      {children}
    </a>
  ),
  usePathname: () => pathname.current,
  useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock('@/features/auth/actions', () => ({ endSession: vi.fn(), logout: vi.fn() }))
// Like the real picker, this one remembers its own choice for as long as it stays mounted.
vi.mock('@/features/design/theme-picker', async () => {
  const { useState } = await import('react')
  return {
    ThemePicker: () => {
      const [chosen, setChosen] = useState('coded')
      return (
        <button data-testid="theme-picker" onClick={() => setChosen('native')} type="button">
          {chosen}
        </button>
      )
    },
  }
})
const { query } = vi.hoisted(() => ({ query: { current: '' } }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query.current) }))

import { SignupProvider } from '@/features/auth/signup-link'
import { SiteLoading } from '@/components/layout/site-loading'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { AppFrame } from './app-frame'
import { FrameSwitch } from './frame-switch'
import { FrameShell } from './frame-shell'
import { SignedOutFrame } from './signed-out-frame'

// jsdom has no modal <dialog>.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    setTimeout(() => this.dispatchEvent(new Event('close')), 0)
  }
})

const design = { mode: 'system', textSize: 'normal', theme: 'coded' } as const
const exam = { accountStatus: 'active', displayName: 'Test Learner', exams: ['dtz-b1', 'lid'] }
const plain = { accountStatus: 'active', displayName: 'Test Learner', exams: [] }

function show(user: typeof exam | null, path = '/', { home = '/', page = <p>page</p>, signupOpen = true } = {}) {
  pathname.current = path
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SupportModeProvider initialMode="en">
        <SignupProvider open={signupOpen}>
          <FrameShell design={design} home={home} user={user as never}>
            {page}
          </FrameShell>
        </SignupProvider>
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

const openSheet = () => {
  fireEvent.click(screen.getAllByRole('button', { name: /Account and settings/ })[0]!)
  return within(screen.getByRole('dialog', { hidden: true }))
}

describe('AppFrame', () => {
  it('names its status column, which stands beside the side navigation (#184)', () => {
    render(
      <AppFrame statusColumn={<p>status</p>} statusLabel="Status" title="Today">
        <p>page</p>
      </AppFrame>,
    )
    expect(screen.getByRole('complementary', { name: 'Status' })).toHaveTextContent('status')
  })
})

describe('FrameShell', () => {
  it('has a skip link first, one main landmark and a footer with the legal links', () => {
    show(plain)
    const links = screen.getAllByRole('link')
    expect(links[0]).toHaveAccessibleName('Skip to content')
    expect(links[0]).toHaveAttribute('href', '#main-content')
    expect(screen.getAllByRole('main')).toHaveLength(1)
    const footer = within(screen.getByRole('contentinfo'))
    for (const href of ['/privacy', '/legal-notice', '/terms', '/sources']) {
      expect(footer.getAllByRole('link').some((link) => link.getAttribute('href') === href)).toBe(true)
    }
  })

  it('says who is in, or that nobody is, where the old header said it', () => {
    show(plain)
    expect(screen.getByTestId('account-signed-in')).toHaveTextContent('Test Learner')
    cleanup()
    show(null)
    expect(screen.getByTestId('account-signed-out')).toHaveTextContent('Sign in')
  })

  it('marks the current tab of an exam account', () => {
    show(exam, '/exams/dtz-b1/practise/reading/1')
    const tabs = within(screen.getByRole('navigation', { name: 'Tabs' }))
    expect(tabs.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/words', '/exams/dtz-b1/results', '/exams',
    ])
    expect(tabs.getByRole('link', { name: 'Practise' })).toHaveAttribute('aria-current', 'page')
    expect(tabs.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current')
  })

  it.each([
    ['/exams/lid', 'Overview'],
    ['/exams/lid/cards', 'Cards'],
    ['/exams/lid/quiz/staat', 'Quiz'],
    ['/exams/lid/test/4', 'Test'],
  ])('shows the tabs of the exam one is in and marks the current one: %s (#216)', (at, name) => {
    show(exam, at)
    const tabs = within(screen.getByRole('navigation', { name: 'Tabs' }))
    expect(tabs.getAllByRole('link').map((link) => link.textContent?.trim())).toEqual(['Overview', 'Cards', 'Quiz', 'Test', 'Exams'])
    const current = tabs.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')
    expect(current.map((link) => link.textContent?.trim())).toEqual([name])
  })

  it('keeps the way back to Today on the tabs and the sidebar of "Leben in Deutschland" (#216)', () => {
    query.current = 'from=today'
    show(exam, '/exams/lid')
    query.current = ''

    for (const name of ['Tabs', 'Main navigation']) {
      const hrefs = within(screen.getByRole('navigation', { name })).getAllByRole('link').map((link) => link.getAttribute('href'))
      expect(hrefs, name).toEqual(['/exams/lid?from=today', '/exams/lid/cards?from=today', '/exams/lid?from=today#quiz', '/exams/lid?from=today#test', '/exams'])
    }
  })

  it('says on an exam’s pages which exam this is, with a switcher and the way to the site (#216)', () => {
    show(exam, '/exams/lid/cards')
    // A landmark of its own, so that all of the page is inside one.
    expect(screen.getByRole('navigation', { name: 'This exam' })).toBe(screen.getByTestId('exam-bar'))
    const bar = within(screen.getByTestId('exam-bar'))
    expect(bar.getByText('Leben in Deutschland')).toHaveAttribute('lang', 'de')
    expect(bar.getByRole('button', { name: 'Switch exam' })).toBeInTheDocument()
    expect(bar.getByRole('link', { name: 'All of Vashabid' })).toHaveAttribute('href', '/')
    // Before the page, not inside it, where the player would take it away.
    expect(screen.getByRole('main')).not.toContainElement(screen.getByTestId('exam-bar'))
  })

  it.each([['/words', exam], ['/exams', exam], ['/exams/dtz-b1', plain]] as const)('has no such bar on %s (#216)', (at, user) => {
    show(user, at)
    expect(screen.queryByTestId('exam-bar')).toBeNull()
  })

  it('opens the account sheet with the account, settings, language, appearance and sign out', () => {
    show(plain)
    expect(screen.queryByTestId('theme-picker')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: /Account and settings/ })[0]!)
    const sheet = within(screen.getByRole('dialog', { hidden: true }))
    expect(sheet.getByText('Signed in as Test Learner')).toBeInTheDocument()
    expect(sheet.getByRole('link', { name: /Settings/, hidden: true })).toHaveAttribute('href', '/settings')
    expect(sheet.getByTestId('theme-picker')).toBeInTheDocument()
    // The sign-out page asks first, and warns of what waits on the device (#184).
    expect(sheet.getByRole('link', { name: 'Sign out', hidden: true })).toHaveAttribute('href', '/sign-out')
    expect(sheet.getByRole('radiogroup', { name: 'Language', hidden: true })).toBeInTheDocument()
  })

  it('names the avatar button with the initials it shows (WCAG 2.5.3)', () => {
    show(plain)
    expect(screen.getAllByRole('button', { name: 'TL Account and settings' }).length).toBeGreaterThan(0)
  })

  it('shows the name beside the avatar in the sidebar, and names that button with all it shows', () => {
    show(plain)
    const button = screen.getByRole('button', { name: 'TL Test Learner Account and settings' })
    expect(button.textContent).toMatch(/^TL Test Learner/)
    // The words are apart as the eye reads them: axe compares them with the name.
    expect(button).toHaveTextContent('Test Learner Account and settings')
  })

  it('offers sign in and sign up to a visitor, and no sign out', () => {
    show(null)
    fireEvent.click(screen.getAllByRole('button', { name: /Account and settings/ })[0]!)
    const sheet = within(screen.getByRole('dialog', { hidden: true }))
    expect(sheet.getByRole('link', { name: 'Sign in', hidden: true })).toHaveAttribute('href', '/login')
    expect(sheet.queryByRole('link', { name: 'Sign out', hidden: true })).toBeNull()
  })

  it('gives a visitor a header with the sections and sign in, and no app tabs or sidebar', () => {
    show(null, '/grammar')
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    const sections = within(header.getByRole('navigation', { name: 'Main navigation' }))
    expect(sections.getByRole('link', { name: 'Grammar' })).toHaveAttribute('aria-current', 'page')
    for (const name of ['Home', 'Browse words', 'Batches', 'Phrases', 'Scenarios', 'Shadowing', 'Search', 'Translate']) {
      expect(sections.getByRole('link', { name })).toBeInTheDocument()
    }
    expect(screen.queryByRole('navigation', { name: 'Tabs' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'More of the site' })).toBeNull()
  })

  it('keeps the chosen look in the picker when the sheet is opened again', () => {
    show(plain)
    const open = () => fireEvent.click(screen.getAllByRole('button', { name: /Account and settings/ })[0]!)
    open()
    fireEvent.click(screen.getByTestId('theme-picker'))
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }))
    open()
    expect(screen.getByTestId('theme-picker')).toHaveTextContent('native')
  })

  it('closes the sheet when a visitor goes on to create an account', () => {
    show(null)
    fireEvent.click(screen.getByRole('button', { name: /Account and settings/ }))
    const dialog = screen.getByRole('dialog', { hidden: true })
    fireEvent.click(within(dialog).getByRole('link', { name: 'Create an account', hidden: true }))
    expect(dialog).not.toHaveAttribute('open')
  })

  it('lists each place once in an exam account’s sidebar', () => {
    show(exam, '/exams/dtz-b1')
    const sidebar = document.querySelector<HTMLElement>('.ds-sidenav')!
    const names = within(sidebar).getAllByRole('link', { hidden: true }).map((link) => link.textContent)
    expect(names.filter((name) => name === 'Progress')).toHaveLength(1)
    expect(new Set(names).size).toBe(names.length)
  })

  it('keeps every section of the old header reachable for an exam account', () => {
    show(exam, '/exams/dtz-b1')
    const hrefs = screen.getAllByRole('link', { hidden: true }).map((link) => link.getAttribute('href'))
    for (const href of ['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/en/shadowing', '/search', '/translate', '/review', '/settings']) {
      expect(hrefs).toContain(href)
    }
  })
})

describe('what round 1 of the review asked of the frame', () => {
  it.each([
    ['an exam account', exam],
    ['another account', plain],
    ['a visitor', null],
  ])('reaches Shadowing by a full page load for %s, so that the microphone may be asked for', (_, user) => {
    show(user)
    openSheet()
    const links = screen.getAllByRole('link', { hidden: true, name: 'Shadowing' })
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/en/shadowing')
      expect(link).not.toHaveAttribute('data-client-navigation')
    }
  })

  it.each([
    ['an account', plain],
    ['a visitor', null],
  ])('lets %s choose the support mode in the sheet', (_, user) => {
    show(user)
    const sheet = openSheet()
    const group = sheet.getByRole('radiogroup', { hidden: true, name: messages.SupportMode.label })
    fireEvent.click(within(group).getByRole('radio', { hidden: true, name: messages.SupportMode.both }))
    expect(within(group).getByRole('radio', { hidden: true, name: messages.SupportMode.both })).toBeChecked()
  })

  it('offers no sign up, and sign in once, where accounts are by invitation', () => {
    show(null, '/', { signupOpen: false })
    expect(openSheet().getAllByRole('link', { hidden: true, name: 'Sign in' })).toHaveLength(1)
  })

  it('holds the page behind the sheet still while it is open', async () => {
    show(plain)
    openSheet()
    expect(document.documentElement.style.overflow).toBe('hidden')
    fireEvent.click(screen.getByRole('button', { hidden: true, name: 'Close' }))
    await vi.waitFor(() => expect(document.documentElement.style.overflow).toBe(''))
  })

  it('shows a loading page in the look of the frame', () => {
    show(plain, '/grammar', { page: <SiteLoading /> })
    expect(screen.getByRole('status', { name: messages.Common.loading })).toHaveClass('ds-page')
    // It fills the screen, so that the footer does not jump down when the page arrives.
    expect(screen.getByRole('status')).toHaveStyle({ minHeight: '100dvh' })
    cleanup()
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <SiteLoading />
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('status')).not.toHaveClass('ds-page')
  })
})

describe('the logo (#170)', () => {
  it('leads an account whose goal is the exam to the exam overview, and says so', () => {
    show(exam, '/grammar', { home: '/exams/dtz-b1' })
    const logos = screen.getAllByRole('link', { name: `Vashabid. ${messages.Navigation.examHome}` })
    expect(logos.map((link) => link.getAttribute('href'))).toEqual(['/exams/dtz-b1', '/exams/dtz-b1'])
  })

  it('leads everybody else to the start page', () => {
    show(exam, '/grammar')
    const logos = screen.getAllByRole('link', { name: 'Vashabid. Home' })
    expect(logos.map((link) => link.getAttribute('href'))).toEqual(['/', '/'])
  })
})

describe('the loading page', () => {
  // jsdom cannot tell a server component from a client one; a server component that calls `useInFrame` fails on the server.
  it('is a client component, as it asks whether it stands in the frame', () => {
    expect(readFileSync('src/components/layout/site-loading.tsx', 'utf8')).toMatch(/^'use client'/)
  })
})

describe('FrameSwitch', () => {
  it('leaves the design gallery to bring its own shell, and frames every other page', () => {
    const at = (path: string) => {
      pathname.current = path
      return render(<FrameSwitch bare={<p>bare</p>} framed={<p>framed</p>} />)
    }
    expect(at('/grammar').container).toHaveTextContent(/^framed$/)
    expect(at('/admin-design').container).toHaveTextContent(/^bare$/)
  })
})

describe('AppFrame', () => {
  it('brings the root of the design system with it, for when the frame around pages is off', () => {
    render(<AppFrame title="T"><p>body</p></AppFrame>)
    expect(screen.getByRole('heading', { name: 'T' }).closest('.ds-root')).not.toBeNull()
  })

  it('gives the page its h1, a back link, actions and a status column', () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AppFrame actions={<button type="button">Act</button>} back={{ href: '/words', label: 'Words' }} statusColumn={<p>status</p>} title="A title">
          <p>body</p>
        </AppFrame>
      </NextIntlClientProvider>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'A title' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Words/ })).toHaveAttribute('href', '/words')
    expect(screen.getByRole('complementary')).toHaveTextContent('status')
    expect(screen.getByText('body')).toBeInTheDocument()
  })

  it('has no status column unless the page gives one', () => {
    render(<AppFrame title="T"><p>body</p></AppFrame>)
    expect(screen.queryByRole('complementary')).toBeNull()
  })
})

describe('SignedOutFrame', () => {
  it('centres its content under the logo', () => {
    render(<SignedOutFrame><p>form</p></SignedOutFrame>)
    expect(screen.getByRole('img', { name: 'Vashabid' })).toBeInTheDocument()
    expect(screen.getByText('form')).toBeInTheDocument()
  })
})
