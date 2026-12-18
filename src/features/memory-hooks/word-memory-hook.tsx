'use client'

import { Lightbulb } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useRef, useState, useTransition } from 'react'

import { Button } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { useSupportMode } from '@/features/i18n/support-mode-provider'
import type { VocabularyStatus } from '@/features/learning/vocabulary-service'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { removeMemoryHook } from './actions'
import { HookForm } from './hook-form'
import { GenderImage, MemoryHook, showsHook } from './memory-hook'
import type { WordHooks } from './types'

/**
 * A word page's "Remember it" (#86): the noun's gender image, the memory hook
 * and, for a learner with the word in their vocabulary, the form for a hook
 * of their own. Left out when there is nothing to show or write.
 */
export function WordMemoryHook({
  hooks,
  slug,
  status,
}: {
  hooks: WordHooks
  slug: string
  /** Where the word stands in the reader's vocabulary; null when unknown. */
  status: null | VocabularyStatus
}) {
  const t = useTranslations('MemoryHooks')
  const { supportMode } = useSupportMode()
  const [editing, setEditing] = useState(false)
  const [done, setDone] = useState<'removed' | 'saved' | null>(null)
  const [removeFailed, setRemoveFailed] = useState<'error' | 'visitor' | null>(null)
  const [removing, startRemoving] = useTransition()
  const headingRef = useRef<HTMLHeadingElement>(null)

  const signedIn = status !== null && status !== 'visitor'
  const inVocabulary = status === 'learning' || status === 'known'
  const shown = showsHook(hooks.shown, supportMode) ? hooks.shown : null
  if (!signedIn && !shown && !hooks.genderImage) return null

  // The button that had the focus goes away: the section's heading takes it.
  const finish = (result: 'removed' | 'saved' | null) => {
    setDone(result)
    setEditing(false)
    headingRef.current?.focus()
  }
  const open = () => {
    setDone(null)
    setRemoveFailed(null)
    setEditing(true)
  }
  const remove = () =>
    startRemoving(async () => {
      setDone(null)
      setRemoveFailed(null)
      const formData = new FormData()
      formData.set('slug', slug)
      const result = await removeMemoryHook(formData).catch((error: unknown) => ({ status: isSessionEnded(error) ? ('visitor' as const) : ('error' as const) }))
      if (result.status === 'removed') finish('removed')
      else setRemoveFailed(result.status)
    })

  return (
    <section aria-labelledby="word-memory-hook-title" data-testid="word-memory-hook">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent-100 text-accent-800 dark:bg-accent-950 dark:text-accent-200">
          <Lightbulb aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('eyebrow')}</p>
          <h2
            className="font-display text-3xl font-semibold tracking-tight text-foreground focus-visible:outline-none"
            id="word-memory-hook-title"
            ref={headingRef}
            tabIndex={-1}
          >
            {t('title')}
          </h2>
        </div>
      </div>

      <div className="mt-6 space-y-5">
        {hooks.genderImage ? <GenderImage image={hooks.genderImage} /> : null}
        {shown && !editing ? <MemoryHook hook={shown} /> : null}

        {editing ? (
          <HookForm
            canKeepImage={hooks.editorsImage !== null}
            onCancel={() => finish(null)}
            onSaved={() => finish('saved')}
            own={hooks.own}
            slug={slug}
          />
        ) : signedIn ? (
          <div className="space-y-3">
            {shown ? null : <p className="text-sm leading-6 text-muted">{t('intro')}</p>}
            {inVocabulary ? null : <p className="text-sm leading-6 text-muted">{t('needsVocabulary')}</p>}
            <div className="flex flex-wrap gap-3">
              {inVocabulary ? (
                <Button onClick={open} variant="secondary">
                  {t(hooks.own ? 'edit' : shown ? 'addOver' : 'add')}
                </Button>
              ) : null}
              {hooks.own ? (
                <Button disabled={removing} onClick={remove} variant="ghost">
                  {removing ? t('removing') : t('remove')}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {done ? (
          <p className="text-sm font-semibold text-success" role="status">
            {t(done)}
          </p>
        ) : null}
        {removeFailed ? <FormAlert testId="memory-hook-remove-error">{t(removeFailed)}</FormAlert> : null}
        {removeFailed === 'visitor' ? <SignInInNewTab /> : null}
      </div>
    </section>
  )
}
