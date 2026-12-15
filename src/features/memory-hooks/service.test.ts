import { describe, expect, test } from 'vitest'

import { defaultGenderScheme } from './gender-scheme'
import { InMemoryMemoryHooks } from './in-memory'
import { MemoryHookService } from './service'
import type { HookWord } from './types'

const strand: HookWord = { gender: 'der', id: 1, pluralOnly: false, wordType: 'noun' }
const maria = { id: 7 }
const rahim = { id: 8 }

const beach = {
  alt: 'A long beach',
  filename: 'beach.png',
  height: 400,
  source: {
    attribution: ' Maria Beispiel ',
    licenseName: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Beach.png',
  },
  url: '/api/media/file/beach.png',
  width: 600,
}
const beachView = {
  alt: 'A long beach',
  credit: {
    attribution: 'Maria Beispiel',
    licenseName: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Beach.png',
  },
  height: 400,
  src: '/api/media/file/beach.png',
  width: 600,
}

const english = { keyword: 'strand', scene: 'A strand of seaweed lies on the beach.' }
const bangla = { keyword: 'স্ট্র্যান্ড', scene: 'সৈকতে শৈবালের একটি স্ট্র্যান্ড।' }

function setup(hooks: ConstructorParameters<typeof InMemoryMemoryHooks>[0] = {}) {
  const stored = new InMemoryMemoryHooks(hooks)
  const service = new MemoryHookService(stored)
  return {
    of: async (word = strand, learner: { id: number } | null = maria, genderImages = true) =>
      (await service.forWords([word], learner, { genderImages })).get(String(word.id))!,
    service,
    stored,
  }
}

describe('which memory hook a word shows', () => {
  test("the editors' hook in both languages while the learner has none, for a visitor too", async () => {
    const { of } = setup({ editors: [{ bangla, english, image: beach, review: { banglaReviewed: true }, word: 1 }] })

    const shown = { bangla, english, image: beachView, kind: 'editors' }
    expect((await of()).shown).toEqual(shown)
    expect((await of(strand, null)).shown).toEqual(shown)
  })

  test("the learner's own hook first; another learner still sees the editors'", async () => {
    const { of } = setup({
      editors: [{ english, word: 1 }],
      learners: [{ keyword: 'stranded', learner: 7, scene: null, word: 1 }],
    })

    expect(await of()).toMatchObject({
      own: { keepEditorsImage: false, keyword: 'stranded', scene: null },
      shown: { image: null, keyword: 'stranded', kind: 'own', scene: null },
    })
    expect(await of(strand, rahim)).toMatchObject({ own: null, shown: { english, kind: 'editors' } })
  })

  test("the own hook keeps the editors' image when the learner said so, as it is now", async () => {
    const own = { keepEditorsImage: true, keyword: 'stranded', learner: 7, word: 1 }

    expect(await setup({ editors: [{ english, image: beach, word: 1 }], learners: [own] }).of()).toMatchObject({
      editorsImage: beachView,
      shown: { image: beachView, kind: 'own' },
    })
    expect(await setup({ editors: [{ english, word: 1 }], learners: [own] }).of()).toMatchObject({
      editorsImage: null,
      shown: { image: null, kind: 'own' },
    })
    expect((await setup({ learners: [{ ...own, keepEditorsImage: false }], editors: [{ image: beach, word: 1 }] }).of()).shown).toMatchObject({
      image: null,
    })
  })

  test.each([
    ['not reviewed', { banglaReviewed: false }],
    ['without a review flag', undefined],
  ])('a Bangla hook %s is left out', async (_, review) => {
    const { of } = setup({ editors: [{ bangla, english, review, word: 1 }] })

    expect((await of()).shown).toEqual({ bangla: null, english, image: null, kind: 'editors' })
  })

  test('nothing for a word without a hook, or whose only hook is unreviewed Bangla', async () => {
    expect((await setup().of()).shown).toBeNull()
    expect((await setup({ editors: [{ bangla, image: beach, word: 1 }] }).of()).shown).toBeNull()
  })

  test('an image without a license name never shows; one without a web link shows its credit without links', async () => {
    const image = (source: object) => setup({ editors: [{ english, image: { ...beach, source }, word: 1 }] }).of()

    expect((await image({ licenseName: ' ' })).shown).toMatchObject({ image: null })
    expect((await image({ licenseName: 'CC0', licenseUrl: 'javascript:alert(1)', sourceUrl: 'a book' })).shown).toMatchObject({
      image: { credit: { attribution: null, licenseName: 'CC0', licenseUrl: null, sourceUrl: null } },
    })
  })
})

describe('the gender image', () => {
  test.each([
    ['der', 'masculine'],
    ['die', 'feminine'],
    ['das', 'neuter'],
  ] as const)('of a %s noun is the %s scene, with the drawing from the repo', async (gender, name) => {
    const { genderImage } = await setup().of({ ...strand, gender })

    expect(genderImage).toEqual({
      bangla: defaultGenderScheme[name].bangla,
      english: defaultGenderScheme[name].english,
      gender: name,
      image: { alt: '', credit: null, height: 240, src: `/gender-images/${name}.svg`, width: 320 },
    })
  })

  test("is the editors' scene and image where they changed it", async () => {
    const { of } = setup({ scheme: { masculine: { bangla: 'গর্জন করে', english: 'It roars.', image: beach } } })

    expect((await of()).genderImage).toEqual({ bangla: 'গর্জন করে', english: 'It roars.', gender: 'masculine', image: beachView })
  })

  test.each([
    ['a verb', { ...strand, gender: null, wordType: 'verb' }],
    ['a noun without a gender', { ...strand, gender: null }],
    ['a plural-only noun', { ...strand, gender: 'die' as const, pluralOnly: true }],
  ])('is none for %s', async (_, word) => {
    expect((await setup().of(word)).genderImage).toBeNull()
  })

  test('is none when the learner switched the gender images off', async () => {
    expect((await setup().of(strand, maria, false)).genderImage).toBeNull()
  })
})

describe("writing the learner's own hook", () => {
  const word = { slug: 'der-strand' }
  const options = { vocabulary: { 7: [1] }, words: { 'der-strand': 1 } }

  test('adds it, then changes it: one hook per word', async () => {
    const { of, service } = setup(options)

    expect(await service.save({ ...word, keyword: ' strand ', scene: ' a\r\nscene ' }, maria)).toEqual({ status: 'saved' })
    expect((await of()).own).toEqual({ keepEditorsImage: false, keyword: 'strand', scene: 'a\nscene' })

    expect(await service.save({ ...word, keepEditorsImage: true, keyword: 'stranded', scene: '' }, maria)).toEqual({ status: 'saved' })
    expect((await of()).own).toEqual({ keepEditorsImage: true, keyword: 'stranded', scene: null })
  })

  test("removes it, and the editors' hook shows again; a second removal changes nothing", async () => {
    const { of, service } = setup({ ...options, editors: [{ english, word: 1 }] })
    await service.save({ ...word, keyword: 'stranded' }, maria)

    expect(await service.remove(word, maria)).toEqual({ status: 'removed' })
    expect(await of()).toMatchObject({ own: null, shown: { kind: 'editors' } })
    expect(await service.remove(word, maria)).toEqual({ status: 'removed' })
  })

  test.each([
    ['no keyword', { keyword: '  ' }, 'keyword-missing'],
    ['a keyword of 81 characters', { keyword: 'k'.repeat(81) }, 'keyword-too-long'],
    ['a scene of 501 characters', { keyword: 'strand', scene: 's'.repeat(501) }, 'scene-too-long'],
  ] as const)('refuses %s and says which', async (_, input, problem) => {
    const { of, service } = setup(options)

    expect(await service.save({ ...word, ...input }, maria)).toEqual({ problem, status: 'invalid' })
    expect((await of()).own).toBeNull()
  })

  test('refuses a word that is not in the vocabulary, an unknown word, and a visitor', async () => {
    const { service } = setup(options)

    expect(await service.save({ ...word, keyword: 'strand' }, rahim)).toEqual({ status: 'not-in-vocabulary' })
    expect(await service.save({ keyword: 'strand', slug: 'no-such-word' }, maria)).toEqual({ status: 'error' })
    expect(await service.save({ ...word, keyword: 'strand' }, null)).toEqual({ status: 'visitor' })
    expect(await service.remove(word, null)).toEqual({ status: 'visitor' })
  })
})
