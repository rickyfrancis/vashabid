'use client'

import { useField, useFormFields } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'
import { useEffect, useState } from 'react'

interface StoredMeaning {
  definitionGerman?: null | string
  englishTerms?: null | { term?: null | string }[]
  meaningId?: null | string
}

interface MeaningOption {
  label: string
  value: string
}

/** What was loaded, for which word; anything else is still loading. */
type Loaded = { options: MeaningOption[]; status: 'ready'; wordID: number | string } | { status: 'error'; wordID: number | string }

function relationshipID(value: unknown): null | number | string {
  if (value !== null && typeof value === 'object') return relationshipID((value as { id?: unknown }).id)
  return typeof value === 'number' || (typeof value === 'string' && value !== '') ? value : null
}

/** "1. sich zu Fuß fortbewegen (go, walk)": the definition, else the English terms. */
function toOptions(meanings: readonly StoredMeaning[]): MeaningOption[] {
  return meanings.flatMap((meaning, index) => {
    if (!meaning.meaningId) return []
    const definition = meaning.definitionGerman?.trim() ?? ''
    const terms = (meaning.englishTerms ?? [])
      .map((row) => row.term?.trim() ?? '')
      .filter((term) => term.length > 0)
      .join(', ')
    const text = definition && terms ? `${definition} (${terms})` : definition || terms || meaning.meaningId
    return [{ label: `${index + 1}. ${text}`, value: meaning.meaningId }]
  })
}

/**
 * The example's meaning, picked from the meanings of its word: a select
 * that stores the meaning id (#22), so editors never type an id.
 */
export const MeaningPicker: TextFieldClientComponent = ({ field, path, readOnly }) => {
  const { setValue, value } = useField<null | string>({ path })
  const wordID = useFormFields(([fields]) => relationshipID(fields.word?.value))
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (wordID === null) return
    const controller = new AbortController()
    fetch(`/api/words/${wordID}?depth=0&draft=true&select[meanings]=true`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('The word could not be read')
        const word = (await response.json()) as { meanings?: StoredMeaning[] | null }
        setLoaded({ options: toOptions(word.meanings ?? []), status: 'ready', wordID })
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ status: 'error', wordID })
      })
    return () => controller.abort()
  }, [wordID])

  const meanings = loaded !== null && loaded.wordID === wordID ? loaded : { status: 'loading' as const }
  const options = meanings.status === 'ready' ? meanings.options : []
  const current = typeof value === 'string' && value !== '' ? value : ''
  const lost = current !== '' && meanings.status === 'ready' && !options.some((option) => option.value === current)
  const label = typeof field?.label === 'string' ? field.label : 'Meaning'
  const description = typeof field?.admin?.description === 'string' ? field.admin.description : null
  const id = `field-${path.replace(/\./g, '__')}`

  return (
    <div className="field-type select">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select
        className="meaning-picker"
        disabled={readOnly || wordID === null}
        id={id}
        onChange={(event) => setValue(event.target.value === '' ? null : event.target.value)}
        value={current}
      >
        <option value="">No particular meaning</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
        {lost || (current !== '' && meanings.status !== 'ready') ? (
          <option value={current}>
            {lost ? `A meaning the word no longer has (${current})` : current}
          </option>
        ) : null}
      </select>
      {wordID === null ? <p className="field-description">Pick the word first.</p> : null}
      {meanings.status === 'error' ? (
        <p className="field-description" role="status">
          The word’s meanings could not be loaded.
        </p>
      ) : null}
      {description ? <p className="field-description">{description}</p> : null}
    </div>
  )
}
