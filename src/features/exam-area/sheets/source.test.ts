import { describe, expect, test } from 'vitest'

import { sourceOf } from './source'

/** Invented video ids of 11 characters. */
const ID = 'abcDEF12_-3'

describe('where a test from outside comes from', () => {
  test.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=95s`,
    `https://m.youtube.com/watch?app=desktop&v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}&list=PL0123456789`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?t=1m30s&si=xyz`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}?feature=share`,
    `https://www.youtube.com/embed/${ID}`,
    `https://youtube-nocookie.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `http://www.youtube.com/watch?v=${ID}`,
    `HTTPS://YOUTUBE.COM/watch?v=${ID}`,
    `  youtu.be/${ID}  `,
    `www.youtube.com/watch?v=${ID}`,
  ])('knows the video of %s, so that each way to write it is the same test', (entry) => {
    expect(sourceOf(entry)).toMatchObject({ sameAs: `youtube:${ID}`, source: 'youtube', videoId: ID })
  })

  test('keeps the address as it was written, with its time and playlist', () => {
    expect(sourceOf(`https://youtu.be/${ID}?t=95&list=PL1`)).toMatchObject({ address: `https://youtu.be/${ID}?t=95&list=PL1` })
    expect(sourceOf(`youtu.be/${ID}`)).toMatchObject({ address: `https://youtu.be/${ID}` })
  })

  test.each([
    `https://www.youtube.com/watch?v=short`,
    `https://www.youtube.com/watch?v=${ID}extra`,
    'https://www.youtube.com/playlist?list=PL0123456789',
    'https://www.youtube.com/@channel',
    `https://youtube.com.example.com/watch?v=${ID}`,
    `https://notyoutube.com/watch?v=${ID}`,
    `https://youtube.example.com/watch?v=${ID}`,
  ])('takes %s for a page, not a video', (entry) => {
    expect(sourceOf(entry)).toMatchObject({ source: 'link', videoId: null })
  })

  test('knows the same page written another way, and two pages apart', () => {
    const key = (entry: string) => sourceOf(entry)!.sameAs
    const page = key('https://www.example.com/tests/hoeren-3?teil=1')
    expect(key('http://example.com/tests/hoeren-3/?teil=1&utm_source=x')).toBe(page)
    expect(key('https://EXAMPLE.com/tests/hoeren-3?teil=1&fbclid=abc')).toBe(page)
    expect(key('https://example.com/tests/hoeren-3?teil=2')).not.toBe(page)
    expect(key('https://example.com/tests/hoeren-4?teil=1')).not.toBe(page)
    expect(key('https://example.com/Tests/hoeren-3?teil=1')).not.toBe(page)
    expect(key('https://example.com/app#/test/1')).not.toBe(key('https://example.com/app#/test/2'))
    expect(sourceOf('https://example.com/a?b=1#teil')!.address).toBe('https://example.com/a?b=1#teil')
  })

  test('takes anything else for the name of a book, which names a test only together with the test’s name', () => {
    expect(sourceOf('Übungsbuch Deutsch: Band 2', 'Modelltest 1')).toEqual({ address: 'Übungsbuch Deutsch: Band 2', sameAs: expect.stringContaining('book:'), source: 'book', videoId: null })
    const key = (book: string, name: string) => sourceOf(book, name)!.sameAs
    expect(key('übungsbuch  deutsch: band 2 ', ' MODELLTEST 1')).toBe(key('Übungsbuch Deutsch: Band 2', 'Modelltest 1'))
    expect(key('Übungsbuch Deutsch: Band 2', 'Modelltest 2')).not.toBe(key('Übungsbuch Deutsch: Band 2', 'Modelltest 1'))
    expect(sourceOf('Band z.B. 3', 'x')!.source).toBe('book')
  })

  test.each([
    '',
    '   ',
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.com/test.mp3',
    'file:///etc/passwd',
    'https://',
    'https://user:secret@example.com/test',
    `https://example.com/${'a'.repeat(1001)}`,
    'B'.repeat(1001),
  ])('takes nothing from %s', (entry) => {
    expect(sourceOf(entry, 'Test 1')).toBeNull()
  })
})
