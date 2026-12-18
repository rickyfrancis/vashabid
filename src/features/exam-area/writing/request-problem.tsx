import { useTranslations } from 'next-intl'

import { SignInInNewTab } from '@/features/auth/sign-in-in-new-tab'
import { whyRefused } from './requests'
import type { RefusedWhy } from './types'

/** `too-many`: asked for too often lately (`tooMany`); only pages that are refused so say it. */
export type Problem = 'failed' | 'too-many' | RefusedWhy
export const problemOf = (error: unknown): Problem => (whyRefused(error) as Problem | null) ?? 'failed'

/** What went wrong with a button, and what to do. */
export function RequestProblem({ problem }: { problem: Problem }) {
  const t = useTranslations('ExamWriting.problem')
  return (
    <>
      <p className="font-semibold text-error dark:text-accent-300" role="alert">{t(problem)}</p>
      {problem === 'signed-out' || problem === 'other-account' ? <SignInInNewTab /> : null}
    </>
  )
}
