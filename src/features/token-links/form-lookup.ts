import { linkableForms, type LinkableWordSource } from './linkable-forms'

/** A list word a token can link to: its reference and what the rules and i+1 scores read. */
export interface LinkCandidate<Ref> {
  batch: number
  rank: number
  ref: Ref
  wordType: string
}

/**
 * The form lookup port: which list words have a form. The token linker is
 * pure and asks only this, so it runs on Wörter's tables in prepare and on
 * what Vashabid stores when an editor saves a sentence.
 */
export interface FormLookup<Ref> {
  /** The words with this form, exactly as written (case and umlauts count). */
  wordsWithForm(form: string): readonly LinkCandidate<Ref>[]
  /** The separable verbs with this split form (*fängt* … *an*). */
  verbsWithSplitForm(finite: string, particle: string): readonly LinkCandidate<Ref>[]
}

/** A word with the reference the linker gives its tokens (an import key, a stored id). */
export type LinkableWord<Ref> = LinkableWordSource & { ref: Ref }

function addTo<Ref>(index: Map<string, LinkCandidate<Ref>[]>, key: string, candidate: LinkCandidate<Ref>) {
  const candidates = index.get(key)
  if (!candidates) index.set(key, [candidate])
  else if (!candidates.includes(candidate)) candidates.push(candidate)
}

/** An in-memory lookup over the given words' forms (`linkableForms`). */
export function formLookupOf<Ref>(words: Iterable<LinkableWord<Ref>>): FormLookup<Ref> {
  const forms = new Map<string, LinkCandidate<Ref>[]>()
  const splitForms = new Map<string, LinkCandidate<Ref>[]>()
  for (const word of words) {
    const candidate: LinkCandidate<Ref> = {
      batch: word.batch ?? 0,
      rank: word.rank ?? Number.MAX_SAFE_INTEGER,
      ref: word.ref,
      wordType: word.wordType,
    }
    const linkable = linkableForms(word)
    for (const form of linkable.forms) addTo(forms, form, candidate)
    for (const split of linkable.splitForms) addTo(splitForms, `${split.finite} ${split.particle}`, candidate)
  }
  return {
    verbsWithSplitForm: (finite, particle) => splitForms.get(`${finite} ${particle}`) ?? [],
    wordsWithForm: (form) => forms.get(form) ?? [],
  }
}
