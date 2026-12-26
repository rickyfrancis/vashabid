import type { Where } from 'payload'
import { describe, expect, test } from 'vitest'

import { findPublished } from '@/lib/payload'
import { FalseFriendRepository } from './repository'
import { FalseFriendService } from './service'

type Doc = Record<string, unknown> & { id: number }

function matches(doc: Doc, where: Where): boolean {
  return Object.entries(where).every(([field, condition]) => {
    if (field === 'and') return (condition as Where[]).every((part) => matches(doc, part))
    return doc[field] === (condition as { equals: unknown }).equals
  })
}

/** Payload as `findPublished` reads it: published documents only, filtered by the query. */
function serviceOver(store: { 'false-friends': Doc[]; words: Doc[] }) {
  const find = (async (collection: 'false-friends' | 'words', options: { sort?: 'id'; where: Where }) => {
    const docs = store[collection].filter((doc) => doc._status === 'published' && matches(doc, options.where))
    // Unsorted, documents come as stored.
    return { docs: options.sort === 'id' ? docs.toSorted((a, b) => a.id - b.id) : docs }
  }) as unknown as typeof findPublished
  return new FalseFriendService(new FalseFriendRepository(find))
}

const published = { _status: 'published', lifecycleStatus: 'active' }
const word: Doc = { ...published, id: 12, slug: 'bekommen' }
const entry: Doc = { ...published, german: 'bekommen', id: 1, means: 'get; receive', notMeans: 'become', word: 12 }

describe('the false friends of a word page', () => {
  test('the word’s own entries only', async () => {
    const other: Doc = { ...entry, german: 'also', id: 2, word: 31 }
    const entries = await serviceOver({ 'false-friends': [entry, other], words: [word] }).getForWord('bekommen')

    expect(entries.map((found) => found.german)).toEqual(['bekommen'])
  })

  test('two entries of a word come in Wörter’s order', async () => {
    const second: Doc = { ...entry, id: 2, notMeans: 'befit' }
    const entries = await serviceOver({ 'false-friends': [second, entry], words: [word] }).getForWord('bekommen')

    expect(entries.map((found) => found.notMeans)).toEqual(['become', 'befit'])
  })

  test('an archived false friend is not shown', async () => {
    const archived: Doc = { ...entry, lifecycleStatus: 'archived' }

    expect(await serviceOver({ 'false-friends': [archived], words: [word] }).getForWord('bekommen')).toEqual([])
  })

  test('an unpublished (draft) false friend is not shown', async () => {
    const draft: Doc = { ...entry, _status: 'draft' }

    expect(await serviceOver({ 'false-friends': [draft], words: [word] }).getForWord('bekommen')).toEqual([])
  })

  test('nothing for an archived word', async () => {
    const archived: Doc = { ...word, lifecycleStatus: 'archived' }

    expect(await serviceOver({ 'false-friends': [entry], words: [archived] }).getForWord('bekommen')).toEqual([])
  })
})
