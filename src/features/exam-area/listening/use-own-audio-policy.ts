import { playsOwnAudioOn } from '@/lib/security-headers'
import { useOwnPolicy } from '../use-own-policy'

/** For a page that plays the site's own listening audio (#146): `playsOwnAudioOn` in the security headers. */
export function useOwnAudioPolicy(): void {
  useOwnPolicy(playsOwnAudioOn)
}
