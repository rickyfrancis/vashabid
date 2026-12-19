import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/features/i18n/types'
import { getSession } from '@/features/auth/session.server'
import { setDesignView } from '@/features/design/actions'
import { DesignGallery } from '@/features/design/gallery/design-gallery'
import { getDesignPreferences } from '@/features/design/preferences.server'
import { buttonClass } from '@/components/ds'

export const metadata: Metadata = { robots: { follow: false, index: false } }

/** The design gallery: every component in every state. Admins only; everybody else gets the 404 of a page that is not there. */
export default async function AdminDesignPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  const session = await getSession()
  if (session?.user.role !== 'admin') notFound()
  const t = await getTranslations({ locale, namespace: 'Design.gallery' })
  const initial = await getDesignPreferences()

  return (
    <DesignGallery
      initial={initial}
      viewButton={
        <form action={setDesignView.bind(null, 'old')}>
          <button className={buttonClass({ size: 'sm', variant: 'secondary' })} type="submit">{t('viewOld')}</button>
        </form>
      }
    />
  )
}
