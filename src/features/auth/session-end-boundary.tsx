'use client'

import { usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Component, type ReactNode } from 'react'

import { PageContainer } from '@/components/layout'
import { Button, buttonStyles, ErrorState } from '@/components/ui'
import { RETURN_PARAMETER } from '@/lib/private-installation/return-address'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { FormAlert } from './auth-form-parts'
import { SignInInNewTab } from './sign-in-in-new-tab'

interface Props {
  children: ReactNode
  /** Stands in for a part of a page that holds more than this part: the rest stays as it is. */
  part?: boolean
}

/**
 * Offers signing in when an action in it was refused because the session has ended (#130), and has not dealt with that
 * itself. Every other error goes on to the next boundary. Another page, also one reached with Back, is shown again.
 */
export function SessionEndBoundary(props: Props) {
  return <Boundary {...props} path={usePathname()} />
}

interface State {
  ended: boolean
  /** The page it ended on. */
  path: string
}

class Boundary extends Component<Props & { path: string }, State> {
  state = { ended: false, path: this.props.path }

  static getDerivedStateFromError(error: unknown) {
    if (!isSessionEnded(error)) throw error
    return { ended: true }
  }

  static getDerivedStateFromProps({ path }: { path: string }, state: State): null | Partial<State> {
    return path === state.path ? null : { ended: false, path }
  }

  render() {
    if (!this.state.ended) return this.props.children
    return this.props.part ? <PartEnded again={() => this.setState({ ended: false })} /> : <PageEnded />
  }
}

function PageEnded() {
  const t = useTranslations('Errors')
  const auth = useTranslations('Auth')
  const back = encodeURIComponent(`${window.location.pathname}${window.location.search}`)
  const login = `/${useLocale()}/login?${RETURN_PARAMETER}=${back}`

  return (
    <PageContainer className="flex flex-1 items-center py-20" size="narrow">
      <ErrorState
        // Not within the app: nothing of the ended session is to stay.
        action={<a className={buttonStyles()} href={login}>{auth('loginLink')}</a>}
        className="w-full"
        description={t('sessionEnded')}
        title={t('sessionEndedTitle')}
      />
    </PageContainer>
  )
}

function PartEnded({ again }: { again: () => void }) {
  const t = useTranslations('Errors')
  const common = useTranslations('Common')

  return (
    <div className="mt-4 space-y-3">
      <FormAlert testId="session-ended-here">{t('sessionEndedHere')}</FormAlert>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={again} size="sm" variant="secondary">{common('retry')}</Button>
        <SignInInNewTab />
      </div>
    </div>
  )
}
