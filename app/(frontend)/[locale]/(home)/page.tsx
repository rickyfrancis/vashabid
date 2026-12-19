import { AccountDeletedNotice } from '@/features/account/account-deleted-notice'
import { getSession } from '@/features/auth/session.server'
import { newDesign } from '@/features/design/rollout.server'
import { HomePageContent } from '@/features/home/home-page-content'
import { PersonalHomeContent } from '@/features/home/personal-home-content'
import { personalHomeForSession } from '@/features/home/personal-home.server'
import { PublicStartContent } from '@/features/home/public-start-content'
import { HomeService } from '@/features/home/service'

type HomePageProps = {
  searchParams: Promise<{ account?: string | string[] }>
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const session = await getSession()
  const [framed, { account }] = await Promise.all([newDesign('frame', session?.user ?? null), searchParams])

  // Where the frame is on, a signed-in account gets a personal Home and a visitor the restyled start page.
  if (framed && session) {
    const personal = await personalHomeForSession()
    if (personal) {
      return (
        <div className="ds-page">
          <PersonalHomeContent home={personal.home} name={personal.name} />
        </div>
      )
    }
  }
  const home = await new HomeService().getHomePage()
  return (
    <>
      {account === 'deleted' && !session ? <AccountDeletedNotice /> : null}
      {framed ? <PublicStartContent home={home} /> : <HomePageContent home={home} />}
    </>
  )
}
