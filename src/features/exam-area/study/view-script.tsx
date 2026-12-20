import { cspNonce } from '@/features/design/nonce.server'
import { studyViewBootScript } from './view'

/** The remembered view of a study letter, on the page before it is painted (see `view.ts`). */
export async function StudyViewScript() {
  return <script dangerouslySetInnerHTML={{ __html: studyViewBootScript }} nonce={await cspNonce()} />
}
