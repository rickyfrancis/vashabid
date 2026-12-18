'use client'

import { useTranslations } from 'next-intl'
import { useActionState, useId } from 'react'

import { Button, Input, Textarea } from '@/components/ui'
import { FormAlert } from '@/features/auth/auth-form-parts'
import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { isSessionEnded } from '@/lib/private-installation/session-ended'
import { saveMemoryHook } from './actions'
import { MAX_KEYWORD_LENGTH, MAX_SCENE_LENGTH } from './limits'
import type { HookProblem, SaveHookResult } from './service'
import type { OwnHook } from './types'

interface FormState {
  result: null | SaveHookResult
  /** What was typed: the form is filled with it again after a refused save. */
  values: { keepEditorsImage: boolean; keyword: string; scene: string }
}

const problemField: Record<HookProblem, 'keyword' | 'scene'> = {
  'keyword-missing': 'keyword',
  'keyword-too-long': 'keyword',
  'scene-too-long': 'scene',
}

/** Adds or changes the learner's own hook on one word. */
export function HookForm({
  canKeepImage,
  onCancel,
  onSaved,
  own,
  slug,
}: {
  /** The editors have an image the learner can keep. */
  canKeepImage: boolean
  onCancel: () => void
  onSaved: () => void
  own: null | OwnHook
  slug: string
}) {
  const t = useTranslations('MemoryHooks')
  const baseId = useId()
  const [{ result, values }, formAction, pending] = useActionState(
    async (_previous: FormState, formData: FormData): Promise<FormState> => {
      const saved = await saveMemoryHook(formData).catch((error: unknown): SaveHookResult => ({ status: isSessionEnded(error) ? 'visitor' : 'error' }))
      if (saved.status === 'saved') onSaved()
      return {
        result: saved,
        values: {
          keepEditorsImage: formData.get('keepEditorsImage') === 'on',
          keyword: String(formData.get('keyword') ?? ''),
          scene: String(formData.get('scene') ?? ''),
        },
      }
    },
    {
      result: null,
      values: { keepEditorsImage: own?.keepEditorsImage ?? false, keyword: own?.keyword ?? '', scene: own?.scene ?? '' },
    },
  )

  const problem = result?.status === 'invalid' ? result.problem : null
  const field = (name: 'keyword' | 'scene', max: number) => {
    const id = `${baseId}-${name}`
    const invalid = problem !== null && problemField[problem] === name
    return {
      hint: (
        <p className="mb-2 text-sm text-muted" id={`${id}-hint`}>
          {t(`${name}Hint`, { max })}
        </p>
      ),
      input: {
        'aria-describedby': invalid ? `${id}-hint ${id}-problem` : `${id}-hint`,
        'aria-invalid': invalid,
        defaultValue: values[name],
        id,
        maxLength: max,
        name,
      },
      label: (
        <label className="mb-1 block text-sm font-semibold text-foreground" htmlFor={id}>
          {t(`${name}Label`)}
        </label>
      ),
      problem: invalid ? (
        <p className="mt-2 text-sm font-medium text-error" id={`${id}-problem`}>
          {t(`problem_${problem}`, { max })}
        </p>
      ) : null,
    }
  }
  const keyword = field('keyword', MAX_KEYWORD_LENGTH)
  const scene = field('scene', MAX_SCENE_LENGTH)

  return (
    <form action={formAction} className="space-y-5" data-testid="memory-hook-form">
      <input name="slug" readOnly type="hidden" value={slug} />
      <div>
        {keyword.label}
        {keyword.hint}
        <Input autoComplete="off" autoFocus {...keyword.input} />
        {keyword.problem}
      </div>
      <div>
        {scene.label}
        {scene.hint}
        <Textarea rows={3} {...scene.input} />
        {scene.problem}
      </div>
      {canKeepImage ? (
        <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
          <input
            className="mt-0.5 size-4 shrink-0 accent-brand-700"
            defaultChecked={values.keepEditorsImage}
            name="keepEditorsImage"
            type="checkbox"
          />
          {t('keepImage')}
        </label>
      ) : values.keepEditorsImage ? (
        // No image at the moment: the learner's choice stays for when there is one again.
        <input name="keepEditorsImage" readOnly type="hidden" value="on" />
      ) : null}
      <p className="text-sm text-muted">{t('private')}</p>
      {result && result.status !== 'invalid' && result.status !== 'saved' ? (
        <FormAlert testId="memory-hook-error">
          {t(result.status === 'not-in-vocabulary' ? 'notInVocabulary' : result.status)}
        </FormAlert>
      ) : null}
      {/* What was typed stays here to be saved again once signed in. */}
      {result?.status === 'visitor' ? <SignInInNewTab /> : null}
      <div className="flex flex-wrap gap-3">
        <Button disabled={pending} type="submit">
          {pending ? t('saving') : t('save')}
        </Button>
        <Button disabled={pending} onClick={onCancel} variant="secondary">
          {t('cancel')}
        </Button>
      </div>
    </form>
  )
}
