import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { FalseFriendsPageContent } from '@/features/false-friends/false-friends-page-content'
import { FalseFriendService } from '@/features/false-friends/service'
import type { Locale } from '@/features/i18n/types'

type FalseFriendsPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: FalseFriendsPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'FalseFriends' })
  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default async function FalseFriendsPage() {
  const page = await new FalseFriendService().getPage()

  return <FalseFriendsPageContent page={page} />
}
