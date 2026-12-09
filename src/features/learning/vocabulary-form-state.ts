import type { VocabularyStatus } from './vocabulary-service'

/** The word page's vocabulary form: where the word stands, or a failed save. */
export interface VocabularyFormState {
  status: VocabularyStatus | 'error'
}
