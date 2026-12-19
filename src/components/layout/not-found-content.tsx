import { SearchX } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { ErrorState } from '@/components/ui'
import { PageContainer } from './page-container'

/** That there is no page here, with a way on. */
export function NotFoundContent({ children }: { children: React.ReactNode }) {
  const errors = useTranslations('Errors')

  return (
    <PageContainer className="flex flex-1 items-center py-20" size="narrow">
      <ErrorState
        action={children}
        className="w-full"
        description={errors('notFoundDescription')}
        icon={SearchX}
        title={errors('notFoundTitle')}
      />
    </PageContainer>
  )
}
