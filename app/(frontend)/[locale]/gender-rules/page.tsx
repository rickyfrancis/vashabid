import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { GenderRulesPageContent } from '@/features/gender-rules/page-content'
import { GenderRuleService } from '@/features/gender-rules/service'
import type { Locale } from '@/features/i18n/types'

type GenderRulesPageProps = {
  params: Promise<{ locale: Locale }>
}

export async function generateMetadata({ params }: GenderRulesPageProps): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'GenderRules' })

  return { description: t('metadataDescription'), title: t('metadataTitle') }
}

export default async function GenderRulesPage() {
  const page = await new GenderRuleService().getOverviewPage()

  return <GenderRulesPageContent page={page} />
}
