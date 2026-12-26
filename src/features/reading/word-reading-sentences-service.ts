import type { PayloadWordReadingSentences } from './word-reading-sentences-repository'

export class WordReadingSentencesService {
  constructor(private readonly repository: PayloadWordReadingSentences) {}

  async forWord(slug: string, query: { shownSentences: readonly string[] }): Promise<{ germanSentence: string }[]> {
    return this.repository.findContaining(slug, query.shownSentences)
  }
}
