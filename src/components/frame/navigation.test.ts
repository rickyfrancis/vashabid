import { describe, expect, it } from 'vitest'

import { frameNavigation, isCurrentPage, pagesAhead } from './navigation'

const examUser = { accountStatus: 'active' as const, exams: ['dtz-b1' as const, 'lid' as const] }
const plainUser = { accountStatus: 'active' as const, exams: [] }

describe('frameNavigation', () => {
  const hrefs = (items: { href: string }[]) => items.map((item) => item.href)

  it('gives an exam account the tabs of the DTZ and the hub, also on a page of the site (#216)', () => {
    for (const at of ['/', '/words', '/exams', '/exams/dtz-b1/words']) {
      const { tabs } = frameNavigation(examUser, at)
      expect(hrefs(tabs)).toEqual(['/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/words', '/exams/dtz-b1/results', '/exams'])
      expect(tabs.map((tab) => tab.name)).toEqual(['today', 'practise', 'words', 'results', 'exams'])
    }
  })

  it('gives the pages of "Leben in Deutschland" its own tabs (#216)', () => {
    const { tabs, more } = frameNavigation(examUser, '/exams/lid/cards')
    expect(hrefs(tabs)).toEqual(['/exams/lid', '/exams/lid/cards', '/exams/lid#quiz', '/exams/lid#test', '/exams'])
    expect(tabs.map((tab) => tab.name)).toEqual(['overview', 'cards', 'quiz', 'test', 'exams'])
    expect(hrefs(more)).toEqual(expect.arrayContaining(['/', '/words', '/review']))
  })

  it('leaves "Leben in Deutschland" out for an account that may not use it, and the hub with one exam (#213)', () => {
    const { tabs, more } = frameNavigation({ accountStatus: 'active', exams: ['dtz-b1'] }, '/exams/dtz-b1')
    expect(hrefs(tabs)).toEqual(['/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/words', '/exams/dtz-b1/results'])
    expect(hrefs([...tabs, ...more]).filter((href) => href === '/exams' || href.startsWith('/exams/lid'))).toEqual([])
  })

  it('gives an account with only "Leben in Deutschland" the tabs of the site with it among them, and nothing of the DTZ (#213)', () => {
    const { tabs, more } = frameNavigation({ accountStatus: 'active', exams: ['lid'] }, '/words')
    expect(hrefs(tabs)).toEqual(['/', '/words', '/phrases', '/exams/lid', '/review'])
    expect(hrefs([...tabs, ...more]).filter((href) => href.startsWith('/exams'))).toEqual(['/exams/lid'])
    expect(hrefs(more)).toEqual(expect.arrayContaining(['/grammar', '/progress']))
  })

  it('gives that account the tabs of "Leben in Deutschland" on its pages, with the site among the other sections (#216)', () => {
    const { tabs, more } = frameNavigation({ accountStatus: 'active', exams: ['lid'] }, '/exams/lid')
    expect(hrefs(tabs)).toEqual(['/exams/lid', '/exams/lid/cards', '/exams/lid#quiz', '/exams/lid#test'])
    expect(hrefs(more)).toEqual(expect.arrayContaining(['/', '/words', '/phrases', '/grammar', '/review', '/progress']))
  })

  it('lists no address twice', () => {
    for (const exams of [['dtz-b1', 'lid'], ['dtz-b1'], ['lid']] as const) {
      for (const at of ['/', '/exams/dtz-b1', '/exams/lid']) {
        const { tabs, more } = frameNavigation({ accountStatus: 'active', exams: [...exams] }, at)
        const all = hrefs([...tabs, ...more])
        expect(new Set(all).size, `${exams} ${at}`).toBe(all.length)
      }
    }
  })

  it('marks the hub only on the hub (#215)', () => {
    expect(isCurrentPage('/exams', '/exams')).toBe(true)
    expect(isCurrentPage('/exams/lid', '/exams')).toBe(false)
  })

  it('gives other accounts the main sections of the site, at most five as tabs', () => {
    const { tabs, more } = frameNavigation(plainUser)
    expect(tabs.length).toBeLessThanOrEqual(5)
    expect(tabs[0]?.href).toBe('/')
    expect([...tabs, ...more].map((item) => item.href)).toEqual(
      expect.arrayContaining(['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/shadowing', '/search', '/translate']),
    )
  })

  it('keeps every page of the old header reachable for an exam account', () => {
    const { tabs, more } = frameNavigation(examUser)
    const all = [...tabs, ...more].map((item) => item.href)
    expect(all).toEqual(
      expect.arrayContaining(['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/shadowing', '/search', '/translate']),
    )
  })

  it('offers review and progress to a signed-in account, and neither to a visitor', () => {
    const hrefs = (user: Parameters<typeof frameNavigation>[0]) => {
      const { tabs, more } = frameNavigation(user)
      return [...tabs, ...more].map((item) => item.href)
    }
    expect(hrefs(plainUser)).toEqual(expect.arrayContaining(['/review', '/progress']))
    expect(hrefs(null)).not.toContain('/review')
    expect(hrefs(null)).not.toContain('/progress')
  })
})

describe('pagesAhead (#216)', () => {
  const ahead = (exams: ('dtz-b1' | 'lid')[], at: string) => pagesAhead({ accountStatus: 'active', exams }, frameNavigation({ accountStatus: 'active', exams }, at).tabs)

  it('are the tabs, each page once, and the homes of the other exams of the account', () => {
    expect(ahead(['dtz-b1', 'lid'], '/exams/dtz-b1')).toEqual(['/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/words', '/exams/dtz-b1/results', '/exams', '/exams/lid'])
    expect(ahead(['dtz-b1', 'lid'], '/exams/lid')).toEqual(['/exams/lid', '/exams/lid/cards', '/exams', '/exams/dtz-b1'])
    expect(ahead(['dtz-b1'], '/words')).toEqual(['/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/words', '/exams/dtz-b1/results'])
  })
})

describe('isCurrentPage', () => {
  it('marks a section and the pages below it, and the home page only as itself', () => {
    expect(isCurrentPage('/words/der-mann', '/words')).toBe(true)
    expect(isCurrentPage('/words', '/words')).toBe(true)
    expect(isCurrentPage('/wordsmith', '/words')).toBe(false)
    expect(isCurrentPage('/words', '/')).toBe(false)
    expect(isCurrentPage('/', '/')).toBe(true)
  })

  it('does not mark the exam start for the pages below it', () => {
    expect(isCurrentPage('/exams/dtz-b1/practise', '/exams/dtz-b1')).toBe(false)
    expect(isCurrentPage('/exams/dtz-b1', '/exams/dtz-b1')).toBe(true)
    expect(isCurrentPage('/exams/dtz-b1/practise/reading/1', '/exams/dtz-b1/practise')).toBe(true)
  })
})
