import type { NounArticle } from '@/features/words/forms'

export interface GenderTendency {
  article: NounArticle
  ending: string
  examples: readonly string[]
  exceptions: readonly string[]
  listWordExceptions: number
  listWords: number
}

/**
 * Endings that hint at a gender too weakly for Wörter's gender rules (#280):
 * the ones courses teach. Counted on 1 January 2027 over the list's nouns
 * that follow no gender rule; the examples are chosen by hand.
 */
export const genderTendencies: readonly GenderTendency[] = [
  { article: 'die', ending: '-e', examples: ['die Sache', 'die Frage', 'die Liebe', 'die Stunde', 'die Woche'], exceptions: ['der Junge', 'der Name', 'das Auge', 'das Ende', 'der Kaffee'], listWordExceptions: 388, listWords: 1554 },
  { article: 'der', ending: '-er', examples: ['der Vater', 'der Bruder', 'der Fehler', 'der Körper', 'der Meister'], exceptions: ['die Mutter', 'die Schwester', 'das Wasser', 'das Zimmer', 'die Nummer'], listWordExceptions: 214, listWords: 978 },
  { article: 'das', ending: '-o', examples: ['das Auto', 'das Büro', 'das Foto', 'das Risiko', 'das Radio'], exceptions: ['der Euro', 'der Zoo', 'die Info'], listWordExceptions: 51, listWords: 110 },
  { article: 'die', ending: '-ur', examples: ['die Natur', 'die Figur', 'die Spur', 'die Korrektur'], exceptions: ['der Flur', 'das Abitur', 'der Ingenieur'], listWordExceptions: 7, listWords: 45 },
  { article: 'die', ending: '-ik', examples: ['die Musik', 'die Panik', 'die Klinik', 'die Politik', 'die Fabrik'], exceptions: ['der Streik', 'der Katholik'], listWordExceptions: 3, listWords: 43 },
  { article: 'das', ending: '-nis', examples: ['das Ergebnis', 'das Geheimnis', 'das Gefängnis', 'das Ereignis'], exceptions: ['die Erlaubnis', 'die Kenntnis', 'die Wildnis'], listWordExceptions: 13, listWords: 37 },
  { article: 'das', ending: '-ma', examples: ['das Thema', 'das Drama', 'das Koma', 'das Trauma'], exceptions: ['die Firma', 'die Oma', 'die Mama', 'der Pyjama'], listWordExceptions: 8, listWords: 27 },
  { article: 'die', ending: '-anz', examples: ['die Distanz', 'die Bilanz', 'die Substanz', 'die Allianz'], exceptions: ['der Tanz', 'der Glanz', 'der Schwanz', 'der Kranz'], listWordExceptions: 7, listWords: 19 },
  { article: 'der', ending: '-ig', examples: ['der König', 'der Käfig', 'der Honig', 'der Pfennig'], exceptions: [], listWordExceptions: 0, listWords: 12 },
  { article: 'der', ending: '-ast', examples: ['der Gast', 'der Palast', 'der Toast', 'der Mast'], exceptions: ['die Last', 'die Rast'], listWordExceptions: 2, listWords: 11 },
]

/** The share of an ending's nouns that have its article. */
export function tendencyShare({ listWordExceptions, listWords }: GenderTendency): number {
  return 1 - listWordExceptions / listWords
}

/** The tendency a noun's ending has; null when none, or when the noun is the ending itself (*der Ast*). */
export function genderTendencyOf(lemma: string): GenderTendency | null {
  const noun = lemma.toLowerCase()
  return (
    genderTendencies.find(({ ending }) => noun.endsWith(ending.slice(1)) && noun.length > ending.length - 1) ?? null
  )
}
