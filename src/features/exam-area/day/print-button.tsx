'use client'

import { useTranslations } from 'next-intl'

import { Button } from '@/components/ui'

/** Prints the page; the print hides the site around it. */
export function PrintButton() {
  const t = useTranslations('ExamArea.day')
  return (
    <Button className="mt-3 print:hidden" data-print-button="" onClick={() => window.print()} type="button" variant="secondary">
      {t('print')}
    </Button>
  )
}
