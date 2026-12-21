import { cspNonce } from '@/features/design/nonce.server'

/** A remembered choice of a study page, on the page before it is painted (see `view.ts`). */
export async function DeviceChoiceScript({ script }: { script: string }) {
  return <script dangerouslySetInnerHTML={{ __html: script }} nonce={await cspNonce()} />
}
