'use client'

import { Lightbulb } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { SupportMode } from '@/features/i18n/support-mode'
import { useSupportMode } from '@/features/i18n/support-mode-provider'
import { CreditedImage } from './credited-image'
import type { GenderImageView, HookText, MemoryHookView } from './types'

/**
 * The editors' texts a support mode shows. There is no English in place of
 * missing Bangla: a keyword that sounds right to an English ear is no hook
 * for someone who asked for Bangla only.
 */
function editorsTexts(hook: Extract<MemoryHookView, { kind: 'editors' }>, mode: SupportMode) {
  return [
    ...(mode !== 'bn' && hook.english ? [{ lang: 'en', text: hook.english }] : []),
    ...(mode !== 'en' && hook.bangla ? [{ lang: 'bn', text: hook.bangla }] : []),
  ]
}

/** Whether a hook has anything to show in the support mode. */
export function showsHook(hook: MemoryHookView | null, mode: SupportMode): hook is MemoryHookView {
  return hook !== null && (hook.kind === 'own' || editorsTexts(hook, mode).length > 0)
}

function HookWords({ lang, text }: { lang?: string; text: HookText }) {
  return (
    <div lang={lang}>
      <p className="text-lg font-semibold text-foreground">{text.keyword}</p>
      {text.scene ? <p className="mt-1 whitespace-pre-line leading-7 text-foreground">{text.scene}</p> : null}
    </div>
  )
}

/** A word's memory hook: the learner's own, or the editors' in the support language; nothing when it has no text there. */
export function MemoryHook({ hook }: { hook: MemoryHookView }) {
  const t = useTranslations('MemoryHooks')
  const { supportMode } = useSupportMode()
  if (!showsHook(hook, supportMode)) return null

  return (
    <div className="rounded-2xl border border-border bg-surface-muted/70 p-5" data-testid="memory-hook">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-muted">
        <Lightbulb aria-hidden="true" size={14} />
        {t(hook.kind === 'own' ? 'ownLabel' : 'editorsLabel')}
      </p>
      <div className="mt-3 space-y-4">
        {hook.kind === 'own' ? (
          <HookWords text={hook} />
        ) : (
          editorsTexts(hook, supportMode).map(({ lang, text }) => <HookWords key={lang} lang={lang} text={text} />)
        )}
        {hook.image ? <CreditedImage image={hook.image} /> : null}
      </div>
    </div>
  )
}

/** A noun's gender image: the same scene for every noun of its gender. */
export function GenderImage({ image }: { image: GenderImageView }) {
  const t = useTranslations('MemoryHooks')
  const { supportMode } = useSupportMode()

  return (
    <div className="rounded-2xl border border-border bg-surface-muted/70 p-5" data-testid="gender-image">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">{t('genderLabel')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-5">
        <CreditedImage className="max-h-32" image={image.image} />
        <div className="min-w-48 flex-1 space-y-2 leading-7 text-foreground">
          {supportMode !== 'bn' ? <p lang="en">{image.english}</p> : null}
          {supportMode !== 'en' ? <p lang="bn">{image.bangla}</p> : null}
        </div>
      </div>
    </div>
  )
}
