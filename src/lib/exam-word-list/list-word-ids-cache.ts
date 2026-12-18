import { oncePerProcess } from '@/lib/rate-limit/once-per-process'

/** How long the list word ids are kept: an import in another process (the command) shows within a minute. */
export const LIST_WORD_IDS_LIFE = 60_000

export interface ListWordIdsCache {
  /** The ids, loaded with `load` when there are none younger than the cache's life. */
  get(load: () => Promise<readonly number[]>, now?: number): Promise<readonly number[]>
  forget(): void
}

/**
 * The exam path's list word ids (#145), kept for a while: every review action asks for them, and they change only with
 * an import. Two asking at once share one load; a failed load is not kept.
 */
export function makeListWordIdsCache(life = LIST_WORD_IDS_LIFE): ListWordIdsCache {
  let kept: null | { at: number; ids: Promise<readonly number[]> } = null
  return {
    forget() {
      kept = null
    },
    get(load, now = Date.now()) {
      if (kept && now - kept.at < life) return kept.ids
      const loading = { at: now, ids: load() }
      kept = loading
      loading.ids.catch(() => {
        if (kept === loading) kept = null
      })
      return loading.ids
    },
  }
}

/** The one cache of the process: the import in the same process forgets it. */
export const listWordIdsCache = (): ListWordIdsCache => oncePerProcess('exam-list-word-ids', () => makeListWordIdsCache())
