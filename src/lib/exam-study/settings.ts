import { prices } from '@/lib/ai/anthropic/models'
import type { PlanChange } from '@/lib/ai/provider'

type Env = Record<string, string | undefined>

/** The room for a long letter with thinking before it, and the effort that these steps are worth. */
const WRITING: Required<PlanChange> = { effort: 'high', maxTokens: 32_000, model: 'claude-opus-5-5' }

export interface StudyPlans {
  situations: Required<PlanChange>
  writing: Required<PlanChange>
}

/**
 * The model of the writing steps, by the settings `STUDY_MODEL_SITUATIONS` and `STUDY_MODEL_WRITING`: only a model whose price
 * is known, as without one the cost can't be limited. The message names the setting and never what was in it. There is no
 * setting for the gate: it always grades with the site's own grader, its model and its plan.
 */
export function studyPlans(env: Env): StudyPlans {
  const model = (name: string): string | undefined => {
    const value = env[name]?.trim()
    if (!value) return undefined
    if (!prices.has(value)) throw new Error(`${name} must be a model whose price Vashabid knows: ${[...prices.keys()].join(', ')}`)
    return value
  }
  return {
    situations: { ...WRITING, model: model('STUDY_MODEL_SITUATIONS') ?? WRITING.model },
    writing: { ...WRITING, model: model('STUDY_MODEL_WRITING') ?? WRITING.model },
  }
}
