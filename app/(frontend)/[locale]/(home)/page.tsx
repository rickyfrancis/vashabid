import type { Locale } from 'next-intl'

import { AccountDeletedNotice } from '@/features/account/account-deleted-notice'
import { getSession } from '@/features/auth/session.server'
import { newDesign } from '@/features/design/rollout.server'
import { HomePageContent } from '@/features/home/home-page-content'
import { PersonalHomeContent } from '@/features/home/personal-home-content'
import { personalHomeForSession } from '@/features/home/personal-home.server'
import { PublicStartContent } from '@/features/home/public-start-content'
import { HomeService } from '@/features/home/service'
import { redirect } from '@/features/i18n/navigation'

type HomePageProps = {
  params: Promise<{ locale: Locale }>
  searchParams: Promise<{ account?: string | string[] }>
}

export default async function HomePage({ params, searchParams }: HomePageProps) {
  const sessionRead = getSession()
  const framedRead = newDesign('frame')
  // Read side by side. Only a signed-in account in the frame has no use for the start page's words.
  const [session, framed, home, { account }] = await Promise.all([
    sessionRead,
    framedRead,
    framedRead.then(async (framed) => (framed && (await sessionRead) ? null : new HomeService().getHomePage())),
    searchParams,
  ])

  // Where the frame is on, a signed-in account gets a personal Home and a visitor the restyled start page.
  if (!home) {
    const personal = await personalHomeForSession()
    // The session ended between reading it and building the page (#184): the sign-in, not an empty page.
    if (!personal) return redirect({ href: '/login', locale: (await params).locale })
    return (
      <div className="ds-page">
        <PersonalHomeContent home={personal.home} name={personal.name} />
      </div>
    )
  }
  return (
    <>
      {account === 'deleted' && !session ? <AccountDeletedNotice /> : null}
      {framed ? <PublicStartContent home={home} /> : <HomePageContent home={home} />}
    </>
  )
}
