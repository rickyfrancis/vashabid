'use server'

import { revalidatePath } from 'next/cache'

import { memoryHooksForSession } from './memory-hooks.server'
import type { RemoveHookResult, SaveHookResult } from './service'

/** The pages that show a learner's hook, in every locale. */
function refreshPages() {
  revalidatePath('/(frontend)/[locale]/words/[slug]', 'page')
  revalidatePath('/(frontend)/[locale]/review', 'page')
}

/**
 * Adds or changes the signed-in learner's own memory hook on a word page
 * (#86). The learner comes from the session, never the form.
 */
export async function saveMemoryHook(formData: FormData): Promise<SaveHookResult> {
  try {
    const { learner, service } = await memoryHooksForSession()
    const result = await service.save(
      {
        keepEditorsImage: formData.get('keepEditorsImage') === 'on',
        keyword: formData.get('keyword') ?? undefined,
        scene: formData.get('scene') ?? undefined,
        slug: formData.get('slug'),
      },
      learner,
    )
    if (result.status === 'saved') refreshPages()
    return result
  } catch {
    return { status: 'error' }
  }
}

/** Removes the signed-in learner's own memory hook; a second submit changes nothing. */
export async function removeMemoryHook(formData: FormData): Promise<RemoveHookResult> {
  try {
    const { learner, service } = await memoryHooksForSession()
    const result = await service.remove({ slug: formData.get('slug') }, learner)
    if (result.status === 'removed') refreshPages()
    return result
  } catch {
    return { status: 'error' }
  }
}
