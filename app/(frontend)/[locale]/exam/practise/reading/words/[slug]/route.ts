import { featureSession } from '@/features/account-features/require-feature.server'
import { readingServiceFor } from '@/features/exam-area/reading/service'
import { kindOf } from '@/lib/error-kind'
import { privateJson } from '@/lib/private-json'

/** The meaning of a word somebody tapped in a reading task (#139); null for one without a page. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  try {
    const { refused, session } = await featureSession('exam')
    if (!session) return privateJson({ kind: refused }, 404)
    return privateJson(await readingServiceFor(session.user).wordMeaning((await params).slug))
  } catch (error) {
    console.error(`The meaning of a word could not be read (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}
