import { AccountDeletedNotice } from '@/features/account/account-deleted-notice'
import { getSession } from '@/features/auth/session.server'
import { HomePageContent } from '@/features/home/home-page-content'
import { HomeService } from '@/features/home/service'

type HomePageProps = {
  searchParams: Promise<{ account?: string | string[] }>
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [home, { account }, session] = await Promise.all([new HomeService().getHomePage(), searchParams, getSession()])

  return (
    <>
      {account === 'deleted' && !session ? <AccountDeletedNotice /> : null}
      <HomePageContent home={home} />
    </>
  )
}
