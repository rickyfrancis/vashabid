import { cookies } from 'next/headers'
import type { MetadataRoute } from 'next'

import { appManifest } from '@/features/installable-app/manifest'

/** `/manifest.webmanifest`. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  return appManifest((await cookies()).get('NEXT_LOCALE')?.value)
}
