// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import messages from '../../../messages/en.json'

const { pathname } = vi.hoisted(() => ({ pathname: { current: '/' } }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
  usePathname: () => pathname.current,
  useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock('@/features/auth/actions', () => ({ logout: vi.fn() }))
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
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))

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
const exam = { accountStatus: 'active', displayName: 'Test Learner', features: ['exam'] }
const plain = { accountStatus: 'active', displayName: 'Test Learner', features: [] }

function show(user: typeof exam | null, path = '/') {
  pathname.current = path
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <FrameShell design={design} user={user as never}>
        <p>page</p>
      </FrameShell>
    </NextIntlClientProvider>,
  )
}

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
    show(exam, '/exam/practise/reading/1')
    const tabs = within(screen.getByRole('navigation', { name: 'Tabs' }))
    expect(tabs.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/exam', '/exam/practise', '/exam/words', '/exam/lid', '/exam/results',
    ])
    expect(tabs.getByRole('link', { name: 'Practise' })).toHaveAttribute('aria-current', 'page')
    expect(tabs.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current')
  })

  it('opens the account sheet with the account, settings, language, appearance and sign out', () => {
    show(plain)
    expect(screen.queryByTestId('theme-picker')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: /Account and settings/ })[0]!)
    const sheet = within(screen.getByRole('dialog', { hidden: true }))
    expect(sheet.getByText('Signed in as Test Learner')).toBeInTheDocument()
    expect(sheet.getByRole('link', { name: /Settings/, hidden: true })).toHaveAttribute('href', '/settings')
    expect(sheet.getByTestId('theme-picker')).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: 'Sign out', hidden: true })).toBeInTheDocument()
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
    expect(sheet.queryByRole('button', { name: 'Sign out', hidden: true })).toBeNull()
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

  it('keeps every section of the old header reachable for an exam account', () => {
    show(exam, '/exam')
    const hrefs = screen.getAllByRole('link', { hidden: true }).map((link) => link.getAttribute('href'))
    for (const href of ['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/shadowing', '/search', '/translate', '/review', '/progress', '/settings']) {
      expect(hrefs).toContain(href)
    }
  })
})

describe('FrameSwitch', () => {
  it('shows the frame on the site’s pages, and the design gallery as it stood', () => {
    const at = (path: string) => {
      pathname.current = path
      return render(<FrameSwitch framed={<p>framed</p>} plain={<p>plain</p>} />)
    }
    expect(at('/grammar').container).toHaveTextContent(/^framed$/)
    expect(at('/admin-design').container).toHaveTextContent(/^plain$/)
  })
})

describe('AppFrame', () => {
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
